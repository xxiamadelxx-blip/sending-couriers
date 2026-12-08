#!/usr/bin/env python3
"""Sign only prebuilt transfer APKs with the pinned original certificate.

This utility is intended for the protected GitHub release job. It never builds
or imports candidate project code and never prints private signing material.
"""
import argparse
import hashlib
import io
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile

PACKAGE = "ru.courier.finance.transfer"
ALIAS = "courier-transfer"
CERT_SHA256 = "eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1"
ARCHIVE_LIMIT = 128 * 1024
KEY_LIMIT = 64 * 1024
PASSWORD_LIMIT = 1024


def private_bytes(path: Path, limit: int) -> bytes:
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            info = os.fstat(source.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                    or info.st_mode & 0o077 or not 0 < info.st_size <= limit):
                raise ValueError
            data = source.read(limit + 1)
            if not 0 < len(data) <= limit:
                raise ValueError
            return data
    except (OSError, ValueError):
        raise SystemExit("Signing archive must be a private, owned regular file; see signing/README.md.") from None


def read_signer(archive_path: Path, destination: Path) -> tuple[Path, Path]:
    try:
        content = private_bytes(archive_path, ARCHIVE_LIMIT)
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            members = []
            for name, limit in (("signing/courier-transfer.jks", KEY_LIMIT),
                                ("signing/password.txt", PASSWORD_LIMIT)):
                matches = [entry for entry in archive.infolist() if entry.filename == name]
                if len(matches) != 1:
                    raise ValueError
                entry = matches[0]
                mode = entry.external_attr >> 16
                if (entry.is_dir() or stat.S_ISLNK(mode) or not 0 < entry.file_size <= limit):
                    raise ValueError
                members.append(archive.read(entry))
    except (OSError, ValueError, RuntimeError, KeyError, NotImplementedError, zipfile.BadZipFile):
        raise SystemExit("Invalid private signing archive; no release was signed.") from None

    paths = (destination / "courier-transfer.jks", destination / "password.txt")
    for path, data in zip(paths, members):
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "wb") as target:
            target.write(data)
            target.flush()
            os.fsync(target.fileno())
    return paths


def run_private(command: list[str]) -> bytes:
    try:
        return subprocess.check_output(command, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit("Original signing key validation failed; no APK was published.") from None


def apk_metadata(aapt: Path, apk: Path) -> tuple[str, int, str]:
    try:
        output = subprocess.check_output([str(aapt), "dump", "badging", str(apk)], text=True,
                                         stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit(f"Cannot inspect APK metadata: {apk.name}.") from None
    match = re.search(r"(?m)^package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'", output)
    if not match or match[1] != PACKAGE:
        raise SystemExit(f"Wrong applicationId in APK: {apk.name}.")
    return match[1], int(match[2]), match[3]


def verify_signature(java: str, apksigner: Path, apk: Path) -> None:
    try:
        result = subprocess.check_output([java, "-jar", str(apksigner), "verify", "--verbose",
                                          "--print-certs", str(apk)], text=True,
                                         stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit(f"APK signature verification failed: {apk.name}.") from None
    fingerprints = re.findall(r"(?m)^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]+)$", result)
    if ([item.lower() for item in fingerprints] != [CERT_SHA256]
            or "Verified using v2 scheme (APK Signature Scheme v2): true" not in result
            or "Verified using v3 scheme (APK Signature Scheme v3): true" not in result):
        raise SystemExit(f"APK is not signed with the pinned original v2/v3 identity: {apk.name}.")


def sign_apk(java: str, tools: Path, key: Path, password: Path,
             source: Path, target: Path, version: str, code: int) -> None:
    if not source.is_file() or source.stat().st_size <= 0:
        raise SystemExit(f"Unsigned APK is missing: {source.name}.")
    if apk_metadata(tools / "aapt", source) != (PACKAGE, code, version):
        raise SystemExit(f"Unexpected package/version in {source.name}.")
    aligned = target.with_name(target.stem + ".aligned.apk")
    staging = target.with_name(target.stem + ".staging.apk")
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([str(tools / "zipalign"), "-f", "4", str(source), str(aligned)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run([java, "-jar", str(tools / "lib/apksigner.jar"), "sign", "--ks", str(key),
                        "--ks-key-alias", ALIAS, "--ks-pass", "file:" + str(password),
                        "--out", str(staging), str(aligned)], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        verify_signature(java, tools / "lib/apksigner.jar", staging)
        subprocess.run([str(tools / "zipalign"), "-c", "4", str(staging)], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.replace(staging, target)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit(f"Signing or alignment failed for {source.name}; no release was published.") from None
    finally:
        aligned.unlink(missing_ok=True)
        staging.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--signing-archive", type=Path, required=True)
    parser.add_argument("--check-only", action="store_true",
                        help="Validate the original key and pinned certificate without an APK build.")
    parser.add_argument("--sdk", type=Path)
    parser.add_argument("--candidate-unsigned", type=Path)
    parser.add_argument("--candidate-version")
    parser.add_argument("--candidate-code", type=int)
    parser.add_argument("--candidate-output", type=Path)
    parser.add_argument("--previous-signed", type=Path,
                        help="Authentic APK downloaded from the previous production GitHub Release.")
    parser.add_argument("--previous-unsigned", type=Path)
    parser.add_argument("--previous-version")
    parser.add_argument("--previous-code", type=int)
    parser.add_argument("--expected-previous-sha256")
    args = parser.parse_args()

    has_candidate = all((args.sdk, args.candidate_unsigned, args.candidate_version,
                         args.candidate_code is not None, args.candidate_output))
    if args.check_only and (has_candidate or args.previous_signed or args.previous_unsigned):
        parser.error("--check-only cannot be combined with APK inputs.")
    if not args.check_only and not has_candidate:
        parser.error("Signing requires --sdk and all candidate APK metadata/output arguments.")
    if args.previous_unsigned and args.previous_signed:
        parser.error("Choose the historical unsigned baseline or an already signed previous release.")
    has_unsigned_previous = args.previous_unsigned is not None
    has_signed_previous = args.previous_signed is not None
    has_previous_metadata = args.previous_version is not None or args.previous_code is not None
    if has_unsigned_previous != has_previous_metadata or (has_unsigned_previous and
            (not args.previous_version or args.previous_code is None)):
        parser.error("Previous unsigned APK requires its expected version and versionCode.")
    if not has_unsigned_previous and args.expected_previous_sha256:
        parser.error("An expected previous SHA-256 applies only to a rebuilt unsigned baseline.")
    if has_signed_previous and any((args.previous_version, args.previous_code, args.expected_previous_sha256)):
        parser.error("A signed previous release already contains its own version metadata.")
    if has_unsigned_previous and args.candidate_code <= args.previous_code:
        parser.error("Candidate versionCode must exceed the signed baseline.")

    tools = args.sdk / "build-tools/35.0.0" if args.sdk else None
    if not args.check_only and (not (tools / "aapt").is_file() or not (tools / "zipalign").is_file()):
        raise SystemExit("Android build-tools 35.0.0 are required.")
    java = shutil.which("java")
    keytool = shutil.which("keytool")
    if not java or not keytool:
        raise SystemExit("A JDK with java and keytool is required.")

    with tempfile.TemporaryDirectory(prefix="steady-income-release-signer-") as temp_name:
        signer_dir = Path(temp_name)
        os.chmod(signer_dir, 0o700)
        key, password = read_signer(args.signing_archive, signer_dir)
        certificate = run_private([keytool, "-exportcert", "-keystore", str(key), "-storepass:file",
                                   str(password), "-alias", ALIAS])
        if hashlib.sha256(certificate).hexdigest() != CERT_SHA256:
            raise SystemExit("Original signing certificate fingerprint mismatch; no release was signed.")
        run_private([keytool, "-certreq", "-keystore", str(key), "-storepass:file", str(password),
                     "-keypass:file", str(password), "-alias", ALIAS])
        if args.check_only:
            print("Original signer usable; certificate SHA-256:", CERT_SHA256)
            return

        previous_output = None
        if has_unsigned_previous:
            previous_output = args.candidate_output.with_name(
                f"Steady-Income-{args.previous_version}.apk")
            sign_apk(java, tools, key, password, args.previous_unsigned, previous_output,
                     args.previous_version, args.previous_code)
            if args.expected_previous_sha256:
                previous_sha = hashlib.sha256(previous_output.read_bytes()).hexdigest()
                if previous_sha != args.expected_previous_sha256:
                    previous_output.unlink(missing_ok=True)
                    raise SystemExit("Rebuilt prior signed APK does not match the recorded SHA-256; provide the authentic prior APK.")

        if has_signed_previous:
            previous_meta = apk_metadata(tools / "aapt", args.previous_signed)
            if previous_meta[1] >= args.candidate_code:
                raise SystemExit("Candidate versionCode must exceed the previous signed release.")
            verify_signature(java, tools / "lib/apksigner.jar", args.previous_signed)
            previous_output = args.previous_signed

        sign_apk(java, tools, key, password, args.candidate_unsigned,
                 args.candidate_output, args.candidate_version, args.candidate_code)

    if previous_output:
        print("Verified previous signed APK SHA-256:", hashlib.sha256(previous_output.read_bytes()).hexdigest())
    print("Candidate signer SHA-256:", CERT_SHA256)
    print("Candidate APK SHA-256:", hashlib.sha256(args.candidate_output.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
