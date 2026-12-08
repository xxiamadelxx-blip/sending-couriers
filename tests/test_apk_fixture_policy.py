import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from qa.check_apk_fixture import SCREEN, check_apk_fixture


class ApkFixturePolicyTests(unittest.TestCase):
    def make_apk(self, *entries):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        apk = Path(directory.name) / "app.apk"
        with ZipFile(apk, "w") as archive:
            for name, contents in entries:
                archive.writestr(name, contents)
        return apk

    def test_only_the_debug_probe_can_contain_ocr_fixtures(self):
        apk = self.make_apk((SCREEN, b"synthetic"))
        check_apk_fixture(apk, require_probe_fixture=True)
        with self.assertRaisesRegex(ValueError, "non-probe APK"):
            check_apk_fixture(apk)

    def test_other_fixture_names_are_also_rejected_in_transfer_packages(self):
        apk = self.make_apk(("assets/m4-fixture/other.mp4", b"fixture"))
        with self.assertRaisesRegex(ValueError, "non-probe APK"):
            check_apk_fixture(apk)

    def test_debug_probe_requires_nonempty_video_but_transfer_does_not(self):
        apk = self.make_apk(("assets/www/index.html", b"<html>"))
        check_apk_fixture(apk)
        for incomplete in (apk, self.make_apk((SCREEN, b""))):
            with self.assertRaisesRegex(ValueError, "missing or empty"):
                check_apk_fixture(incomplete, require_probe_fixture=True)
