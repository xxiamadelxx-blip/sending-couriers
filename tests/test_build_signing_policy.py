import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]


class BuildSigningPolicyTests(unittest.TestCase):
    def run_isolated_build(self, *arguments, archive=None, private_mode=0o600):
        temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(temporary_directory.cleanup)
        root = Path(temporary_directory.name)
        script = root / "build.py"
        shutil.copy2(REPO_ROOT / "build.py", script)
        if archive is not None:
            path = root / 'recovery.zip'
            path.write_bytes(archive)
            path.chmod(private_mode)
            arguments = (*arguments, '--signing-archive', str(path))
        env = os.environ.copy()
        env.pop('COURIER_SIGNING_ARCHIVE', None)
        return root, subprocess.run(
            [sys.executable, str(script), "--sdk", str(root / "missing-sdk"), *arguments],
            capture_output=True,
            text=True,
            check=False,
            env=env,
        )

    def test_release_build_refuses_to_generate_a_replacement_signer(self):
        root, result = self.run_isolated_build()

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Refusing to generate a replacement key", result.stderr)
        self.assertNotIn("Install Android platform", result.stderr)
        self.assertFalse((root / "signing" / "courier-transfer.jks").exists())

    def test_test_signer_requires_an_explicit_flag(self):
        root, result = self.run_isolated_build("--test-signing")

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Install Android platform", result.stderr)
        self.assertNotIn("Production signing files are missing", result.stderr)
        self.assertFalse((root / "signing" / "qa" / "transfer-test.jks").exists())

    def test_preflight_with_previous_apk_checks_private_signer_before_sdk(self):
        root, result = self.run_isolated_build(
            '--check-signing', '--previous-apk', 'previous.apk', archive=b'invalid'
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Invalid private signing archive', result.stderr)
        self.assertFalse((root / 'build').exists())

    def test_explicit_malformed_archive_does_not_fall_back_or_build(self):
        root, result = self.run_isolated_build('--check-signing', archive=b'invalid')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Invalid private signing archive', result.stderr)
        self.assertFalse((root / 'signing').exists())

    def test_readable_by_others_archive_is_rejected(self):
        _, result = self.run_isolated_build('--check-signing', archive=b'zip', private_mode=0o644)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('chmod 600', result.stderr)

    def test_qa_rejects_production_options(self):
        _, result = self.run_isolated_build('--test-signing', '--check-signing')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('cannot be combined', result.stderr)

    def test_release_refuses_non_transfer_package(self):
        _, result = self.run_isolated_build('--variant', 'release')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('only allowed for transferRelease', result.stderr)

    def test_duplicate_archive_entry_is_rejected(self):
        import io
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as bundle, warnings.catch_warnings():
            warnings.simplefilter('ignore', UserWarning)
            bundle.writestr('signing/courier-transfer.jks', 'not-key-one')
            bundle.writestr('signing/courier-transfer.jks', 'not-key-two')
            bundle.writestr('signing/password.txt', 'test')
        _, result = self.run_isolated_build('--check-signing', archive=buffer.getvalue())
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Invalid private signing archive', result.stderr)


if __name__ == "__main__":
    unittest.main()
