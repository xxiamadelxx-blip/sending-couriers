import subprocess
import tempfile
import unittest
from pathlib import Path

from qa.find_release_baseline import find_release_baseline


class ReleaseBaselineSelectorTests(unittest.TestCase):
    def run_git(self, repo, *args):
        return subprocess.check_output(["git", *args], cwd=repo, text=True).strip()

    def commit(self, repo, message, gradle=None):
        if gradle is not None:
            (repo / "app" / "build.gradle").write_text(gradle, encoding="utf-8")
        (repo / "docs.md").write_text(message, encoding="utf-8")
        self.run_git(repo, "add", ".")
        self.run_git(repo, "commit", "-m", message)
        return self.run_git(repo, "rev-parse", "HEAD")

    def gradle(self, code, name):
        return f"android {{\n    defaultConfig {{\n        versionCode {code}\n        versionName '{name}'\n    }}\n}}\n"

    def test_selects_nearest_requested_release_across_docs_and_candidate_commits(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = Path(temp)
            self.run_git(repo, "init", "-b", "main")
            self.run_git(repo, "config", "user.name", "UI audit test")
            self.run_git(repo, "config", "user.email", "ui-audit@example.invalid")
            (repo / "app").mkdir()
            self.commit(repo, "signed 1.7.53 source", self.gradle(67, "1.7.53"))
            baseline = self.commit(repo, "release acceptance docs")
            self.commit(repo, "candidate 1.7.54", self.gradle(68, "1.7.54"))
            head = self.commit(repo, "candidate audit notes")

            self.assertEqual(find_release_baseline(repo, head, 67), baseline)

    def test_missing_release_code_fails_explicitly(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = Path(temp)
            self.run_git(repo, "init", "-b", "main")
            self.run_git(repo, "config", "user.name", "UI audit test")
            self.run_git(repo, "config", "user.email", "ui-audit@example.invalid")
            (repo / "app").mkdir()
            head = self.commit(repo, "candidate 1.7.54", self.gradle(68, "1.7.54"))
            with self.assertRaisesRegex(RuntimeError, "versionCode 67"):
                find_release_baseline(repo, head, 67)


if __name__ == "__main__":
    unittest.main()
