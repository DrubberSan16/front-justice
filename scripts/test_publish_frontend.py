"""Run on Linux with python3 -B scripts/test_publish_frontend.py."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest

from publish_frontend import BACKUPS, GRACE, exchange, publish, retain_assets


def fixture(site, version):
    entry = f"assets/index-{version * 8}.js"
    lazy = f"assets/lazy-{version * 8}.js"
    (site / "assets").mkdir(parents=True)
    (site / ".vite").mkdir()
    (site / "index.html").write_text(f'<div id="app"></div><script src="/{entry}"></script>')
    (site / entry).write_text(version)
    (site / lazy).write_text(version)
    (site / ".vite/manifest.json").write_text(json.dumps({
        "index.html": {"file": entry, "dynamicImports": ["lazy"]}, "lazy": {"file": lazy},
    }))


class Publication(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.live = self.root / "dist"
        fixture(self.live, "a")
        self.original = self.live.stat().st_ino

    def test_failed_build(self):
        def broken(site):
            fixture(site, "b")
            raise RuntimeError("vite")
        with self.assertRaisesRegex(RuntimeError, "vite"):
            publish(self.root, broken)
        self.assertEqual(self.original, self.live.stat().st_ino)

    def test_missing_lazy_chunk(self):
        def missing(site):
            fixture(site, "b")
            (site / "assets/lazy-bbbbbbbb.js").unlink()
        with self.assertRaisesRegex(ValueError, "lazy-bbbbbbbb"):
            publish(self.root, missing)
        self.assertEqual(self.original, self.live.stat().st_ino)

    def test_rollback(self):
        def failed(live, entry):
            self.assertEqual((live / entry).read_text(), "b")
            raise RuntimeError("bad health")
        with self.assertRaisesRegex(RuntimeError, "bad health"):
            publish(self.root, lambda site: fixture(site, "b"), failed)
        self.assertEqual(self.original, self.live.stat().st_ino)

    def test_retention_and_cleanup(self):
        def verify(live, entry):
            self.assertEqual((live / "assets/lazy-aaaaaaaa.js").read_text(), "a")
            self.assertEqual((live / entry).read_text(), version)
        for version in "bcdef":
            publish(self.root, lambda site: fixture(site, version), verify)
        self.assertEqual(len(list((self.root / ".build/frontend").glob("previous-*"))), BACKUPS)

    def test_expiry_does_not_slide(self):
        previous = self.live
        for version, age in [("b", 0), ("c", GRACE - 1), ("d", GRACE)]:
            site = self.root / version
            fixture(site, version)
            retain_assets(previous, site, age)
            self.assertEqual((site / "assets/lazy-aaaaaaaa.js").exists(), age < GRACE)
            previous = site

    def test_continuous_reads(self):
        other = self.root / "other"
        fixture(other, "b")
        valid = {(site / "index.html").read_bytes() for site in [self.live, other]}
        done = threading.Event()
        errors = []
        def reader():
            try:
                while not done.is_set():
                    self.assertIn((self.live / "index.html").read_bytes(), valid)
            except Exception as error:
                errors.append(error)
        thread = threading.Thread(target=reader)
        thread.start()
        try:
            for _ in range(2000):
                exchange(self.live, other)
        finally:
            done.set()
            thread.join()
        self.assertFalse(errors, errors)


if __name__ == "__main__":
    unittest.main(verbosity=2)
