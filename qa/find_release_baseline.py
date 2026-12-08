#!/usr/bin/env python3
"""Select the nearest first-parent commit with a requested Android versionCode."""

import argparse
import re
import subprocess
from pathlib import Path


def find_release_baseline(repo: Path, commit: str, version_code: int) -> str:
    history = subprocess.check_output(
        ["git", "rev-list", "--first-parent", commit], cwd=repo, text=True
    ).splitlines()
    for candidate in history:
        result = subprocess.run(
            ["git", "show", f"{candidate}:app/build.gradle"],
            cwd=repo,
            text=True,
            capture_output=True,
            check=False,
        )
        if result.returncode:
            continue
        match = re.search(r"(?m)^\s*versionCode\s+(\d+)\s*$", result.stdout)
        if match and int(match.group(1)) == version_code:
            return candidate
    raise RuntimeError(
        f"No first-parent source with versionCode {version_code} was found before {commit}."
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--commit", default="HEAD")
    parser.add_argument("--version-code", type=int, required=True)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args()
    print(find_release_baseline(args.repo.resolve(), args.commit, args.version_code))


if __name__ == "__main__":
    main()
