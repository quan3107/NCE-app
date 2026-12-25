"""deploy/artifacts/test_check.py proves each surface can independently block release."""

from contextlib import chdir, redirect_stderr, redirect_stdout
import io
import os
from pathlib import Path
import secrets
import subprocess
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import check


def add(archive, name, data):
    entry = tarfile.TarInfo(name)
    entry.size = len(data)
    archive.addfile(entry, io.BytesIO(data))


def image(payload):
    layer = io.BytesIO()
    with tarfile.open(fileobj=layer, mode="w:gz") as inner:
        add(inner, "app/file", payload)
    with tarfile.open("image.tar", "w") as outer:
        add(outer, "manifest.json", b'[{"Config":"config","Layers":["layer"]}]')
        add(outer, "config", b'{"rootfs":{"diff_ids":["fixture"]}}')
        add(outer, "layer", layer.getvalue())


class ArtifactTest(unittest.TestCase):
    def test_surfaces(self):
        marker = "nce-check-" + secrets.token_hex(16)
        payload = marker.encode()
        with TemporaryDirectory() as root, chdir(root), patch.dict(
            os.environ, {"NCE_CANARY": marker}, clear=True
        ):
            # Use a disposable index, never the caller's Git directory or index.
            subprocess.run(["git", "init", "-q"], check=True)
            public = Path("public")
            public.mkdir()
            (public / "index.html").write_bytes(b"index")
            for surface in ["clean", "Git index", "backend image", "frontend", "release log"]:
                with self.subTest(surface=surface):
                    Path("tracked").write_bytes(payload if surface == "Git index" else b"ok")
                    subprocess.run(["git", "add", "tracked"], check=True)
                    image(payload if surface == "backend image" else b"ok")
                    (public / "app.js").write_bytes(
                        payload if surface == "frontend" else b"https://api.example.test"
                    )
                    Path("log").write_bytes(payload if surface == "release log" else b"ok")
                    self.verify(surface, marker)

            Path("log").write_bytes(b"")
            self.verify("release log", marker)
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
            status = check.main(["image.tar", "public", "log"])
        self.assertFalse(marker in output.getvalue())
        self.assertEqual(status, 0 if surface == "clean" else 1)
        if status:
            self.assertIn(surface, output.getvalue())


if __name__ == "__main__":
    unittest.main()
