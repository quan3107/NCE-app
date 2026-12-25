"""deploy/artifacts/test_check.py proves each surface can independently block release."""

from contextlib import chdir, redirect_stderr, redirect_stdout
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import subprocess
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import check


def add(archive, name, data, metadata=None):
    entry = tarfile.TarInfo(name)
    if metadata:
        entry.pax_headers = metadata
    entry.size = len(data)
    archive.addfile(entry, io.BytesIO(data))


def image(payload, metadata=None, substitute=False):
    layer = io.BytesIO()
    with tarfile.open(fileobj=layer, mode="w:gz") as inner:
        add(inner, "app/file", payload, metadata)
    layers = ["layer"]
    ids = ["sha256:" + hashlib.sha256(gzip.decompress(layer.getvalue())).hexdigest()]
    if substitute:
        layers.append("layer")
        ids.append("sha256:" + "0" * 64)
    with tarfile.open("image.tar", "w") as outer:
        manifest = [{"Config": "config", "Layers": layers}]
        add(outer, "manifest.json", json.dumps(manifest).encode())
        add(outer, "config", json.dumps({"rootfs": {"diff_ids": ids}}).encode())
        add(outer, "layer", layer.getvalue())


class ArtifactTest(unittest.TestCase):
    def test_surfaces(self):
        marker = "nce-check-" + secrets.token_hex(16)
        payload = marker.encode()
        with TemporaryDirectory() as root, chdir(root), patch.dict(
            os.environ,
            {"NCE_CANARY": marker, "PATH": os.environ.get("PATH", os.defpath)},
            clear=True,
        ):
            # Use a disposable index, never the caller's Git directory or index.
            subprocess.run(["git", "init", "-q"], check=True)
            public = Path("public")
            public.mkdir()
            (public / "index.html").write_bytes(b'<script type="module" src="/app.js"></script>')
            for surface in [
                "clean", "Git index", "backend image", "frontend", "build log", "deployment log",
            ]:
                with self.subTest(surface=surface):
                    Path("tracked").write_bytes(payload if surface == "Git index" else b"ok")
                    subprocess.run(["git", "add", "tracked"], check=True)
                    image(payload if surface == "backend image" else b"ok")
                    (public / "app.js").write_bytes(
                        payload if surface == "frontend" else b"https://api.example.test"
                    )
                    Path("build").write_bytes(payload if surface == "build log" else b"build")
                    Path("log").write_bytes(payload if surface == "deployment log" else b"deploy")
                    self.verify(surface, marker)
                    if surface == "Git index":
                        (public / "tracked").write_bytes(b"clean")
                        subprocess.run(["git", "add", "public/tracked"], check=True)
                        with chdir(public):
                            self.verify("Git index", marker)
                        subprocess.run(
                            ["git", "update-index", "--force-remove", "public/tracked"],
                            check=True,
                        )

            # Compute a valid object id without storing the blob.
            missing = subprocess.check_output(
                ["git", "hash-object", "--stdin"], input=b"unwritten fixture"
            ).strip().decode()
            subprocess.run(
                ["git", "update-index", "--add", "--cacheinfo", f"100644,{missing},absent"],
                check=True,
            )
            self.verify("Git index", marker)
            subprocess.run(["git", "update-index", "--force-remove", "absent"], check=True)

            Path("log").unlink()
            self.verify("deployment log", marker)
            Path("log").hardlink_to("build")
            self.verify("deployment log", marker)
            Path("log").unlink()
            Path("log").write_bytes(b"")
            self.verify("deployment log", marker)
            Path("log").write_bytes(b"deploy")
            Path("link").symlink_to(marker)
            subprocess.run(["git", "add", "link"], check=True)
            Path("link").unlink()
            self.verify("Git index", marker)
            subprocess.run(["git", "update-index", "--force-remove", "link"], check=True)
            image(b"ok", {"SCHILY.xattr.user.test": marker})
            self.verify("backend image", marker)
            image(b"ok", substitute=True)
            self.verify("backend image", marker)
            image(b"ok")
            original = (public / "index.html").read_text()
            for rel in ["stylesheet", "modulepreload"]:
                (public / "index.html").write_text(original + f'<link rel="{rel}" href="/extra">')
                self.verify("frontend", marker)
                (public / "extra").touch()
                self.verify("frontend", marker)
                (public / "extra").write_bytes(b"nonempty")
                self.verify("clean", marker)
                (public / "extra").unlink()
            (public / "index.html").write_text(original)
            (public / "lazy.js").write_bytes(b"chunk")
            (public / "app.js").write_bytes(b"")
            self.verify("frontend", marker)
            (public / "app.js").unlink()
            self.verify("frontend", marker)
            Path("image.tar").write_bytes(b"not a tar")
            self.verify("backend image", marker)
            Path("image.tar").unlink()
            self.verify("backend image", marker)
            subprocess.run(["git", "update-index", "--force-remove", "tracked"], check=True)
            self.verify("Git index", marker)

    def verify(self, surface, marker):
        output = io.StringIO()
        with redirect_stderr(output), redirect_stdout(output):
            status = check.main(["image.tar", "public", "build", "log"])
        self.assertFalse(marker in output.getvalue())
        self.assertEqual(status, 0 if surface == "clean" else 1)
        if status:
            self.assertIn(surface, output.getvalue())


if __name__ == "__main__":
    unittest.main()
