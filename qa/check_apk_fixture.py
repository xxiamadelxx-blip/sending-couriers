"""Verify synthetic OCR assets remain exclusive to the debug probe APK."""

import argparse
from zipfile import ZipFile


FIXTURE_DIR = "assets/m4-fixture/"
SCREEN = FIXTURE_DIR + "screen.mp4"


def check_apk_fixture(apk, require_probe_fixture=False):
    with ZipFile(apk) as archive:
        if require_probe_fixture:
            if SCREEN not in archive.namelist() or archive.getinfo(SCREEN).file_size == 0:
                raise ValueError(f"{apk}: missing or empty debug OCR fixture")
        elif any(name.startswith(FIXTURE_DIR) for name in archive.namelist()):
            raise ValueError(f"{apk}: debug OCR fixture directory in a non-probe APK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk")
    parser.add_argument("--require-probe-fixture", action="store_true")
    args = parser.parse_args()
    try:
        check_apk_fixture(args.apk, args.require_probe_fixture)
    except ValueError as error:
        parser.exit(1, f"{error}\n")
