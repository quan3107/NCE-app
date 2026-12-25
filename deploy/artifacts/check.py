"""deploy/artifacts/check.py checks a disposable release for a synthetic marker."""

import gzip
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
from urllib.parse import unquote, urlsplit


def require(condition):
    if not condition:
        raise ValueError("Incomplete or contaminated evidence")


def scan(stream, marker, digest=None):
    # Retain a suffix so a marker split across two blocks is still detected.
    tail = b""
    while block := stream.read(1024 * 1024):
        if digest is not None:
            digest.update(block)
        data = tail + block
        require(marker not in data)
        tail = data[-len(marker):]


def check_index(marker):
    # Pass the search pattern on stdin and never print matching lines.
    files = subprocess.check_output(
        ["git", "ls-files", "--full-name", "--stage", "-z", "--", ":/"],
        stderr=subprocess.DEVNULL,
    )
    require(files and marker not in files)
    # git grep skips symlinks. Inspect the indexed target, never its referent.
    for entry in files.rstrip(b"\0").split(b"\0"):
        mode, oid, stage = entry.split(b"\t", 1)[0].split()
        require(stage == b"0" and mode in (b"100644", b"100755", b"120000"))
        if mode == b"120000":
            target = subprocess.check_output(
                ["git", "cat-file", "blob", oid], stderr=subprocess.DEVNULL
            )
            require(marker not in target)
    result = subprocess.run(
        ["git", "grep", "--cached", "-a", "-F", "-q", "-f", "-", "--", ":/"],
        input=marker + b"\n", stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        check=False,
    )
    # A missing blob can produce a diagnostic and the same status as no match.
    # Never relay stderr. It may contain a path with the marker.
    require(result.returncode == 1 and not result.stderr)


def check_file(path, marker):
    require(not path.is_symlink() and path.is_file() and path.stat().st_size)
    with path.open("rb") as stream:
        scan(stream, marker)


class EntryAssets(HTMLParser):
    """Collect local Vite entry points so a lazy chunk cannot mask a missing bundle."""

    def __init__(self):
        super().__init__()
        self.entries = set()
        self.has_script = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "script" and "src" in attributes:
            url = attributes["src"]
        elif tag == "link":
            rel = (attributes.get("rel") or "").lower().split()
            if not {"stylesheet", "preload", "modulepreload", "icon"}.intersection(rel):
                return
            url = attributes.get("href")
        else:
            return
        source = urlsplit(url or "")
        if source.scheme or source.netloc:
            return
        path = Path(unquote(source.path).lstrip("/"))
        require(path.parts and ".." not in path.parts)
        if tag == "script":
            self.has_script = True
        self.entries.add(path)


def check_frontend(root, marker):
    require(root.is_dir() and not root.is_symlink())
    check_file(root / "index.html", marker)
    assets = EntryAssets()
    assets.feed((root / "index.html").read_text(encoding="utf8"))
    assets.close()
    require(assets.has_script)
    # iterdir propagates unreadable directory errors.
    pending = [root]
    while pending:
        for path in pending.pop().iterdir():
            require(not path.is_symlink() and marker not in os.fsencode(path.name))
            if path.is_dir():
                pending.append(path)
            else:
                require(path.is_file())
                with path.open("rb") as stream:
                    scan(stream, marker)
                if path.stat().st_size:
                    assets.entries.discard(path.relative_to(root))
    require(not assets.entries)


def check_image(path, marker):
    # Read docker image save output without extracting files or following links.
    check_file(path, marker)
    with tarfile.open(path) as archive:
        def member(name):
            entry = archive.getmember(name)
            require(entry.isfile() and entry.size)
            return archive.extractfile(entry)

        manifest = member("manifest.json").read()
        require(marker not in manifest)
        image, = json.loads(manifest)
        config = member(image["Config"]).read()
        require(marker not in config)
        layers = image["Layers"]
        diff_ids = json.loads(config)["rootfs"]["diff_ids"]
        require(layers and len(layers) == len(diff_ids))
        files = 0
        for name, expected in zip(layers, diff_ids, strict=True):
            digest = hashlib.sha256()
            # Scan the full uncompressed tar including PAX metadata. Support
            # raw and gzip layers from Docker, reject unknown encodings.
            compressed = member(name).read(2) == b"\x1f\x8b"
            with member(name) as raw:
                if compressed:
                    with gzip.GzipFile(fileobj=raw, mode="rb") as stream:
                        scan(stream, marker, digest)
                else:
                    scan(raw, marker, digest)
            require("sha256:" + digest.hexdigest() == expected)
            mode = "r|gz" if compressed else "r|"
            with tarfile.open(fileobj=member(name), mode=mode) as layer:
                for entry in layer:
                    if entry.isfile():
                        files += 1
        require(files)


def main(args):
    surface = "inputs"
    try:
        image, frontend, build, deployment = map(Path, args)
        marker = os.environ["NCE_CANARY"].encode()
        require(re.fullmatch(rb"nce-check-[0-9a-f]{32}", marker))
        surface = "Git index"
        check_index(marker)
        surface = "backend image"
        check_image(image, marker)
        surface = "frontend"
        check_frontend(frontend, marker)
        surface = "build log"
        check_file(build, marker)
        surface = "deployment log"
        check_file(deployment, marker)
        require(not build.samefile(deployment))
    except Exception:
        # Even parser errors and filenames can contain the marker.
        print(f"FAIL: {surface} contains a marker or lacks evidence", file=sys.stderr)
        return 1
    print("PASS: synthetic marker absent from all four surfaces")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
