#!/usr/bin/env python3
"""Build a signed APK; AndroidX sources are compiled through the configured Gradle project."""
import argparse
import atexit
import hashlib
import io
import os
from pathlib import Path
import re
import shutil
import subprocess
import secrets
import stat
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
TRANSFER_PACKAGE = 'ru.courier.finance.transfer'
TRANSFER_CERT_SHA256 = 'eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1'
TRANSFER_ALIAS = 'courier-transfer'
ARCHIVE_NAME = 'Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip'
KEY_NAME = 'courier-transfer.jks'
PASSWORD_NAME = 'password.txt'


def private_bytes(path, limit):
    try:
        # Never accept symlinks, world-readable files, or another owner's files.
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as source:
            info = os.fstat(source.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                    or info.st_mode & 0o077 or not 0 < info.st_size <= limit):
                raise ValueError
            data = source.read(limit + 1)
            if not 0 < len(data) <= limit:
                raise ValueError
            return data
    except (OSError, ValueError):
        raise SystemExit('Signing files must be owned by this user, private (chmod 600), and valid; see signing/README.md.') from None


def prepare_transfer_signer(args, destination):
    configured = args.signing_archive or os.environ.get('COURIER_SIGNING_ARCHIVE')
    legacy = ROOT / 'signing'
    workspace_archive = ROOT.parent / '.shift-control-private' / ARCHIVE_NAME
    if configured or workspace_archive.exists() or workspace_archive.is_symlink():
        archive = Path(configured).expanduser() if configured else workspace_archive
        try:
            with zipfile.ZipFile(io.BytesIO(private_bytes(archive, 128 * 1024))) as bundle:
                entries = []
                for name, limit in ((KEY_NAME, 64 * 1024), (PASSWORD_NAME, 1024)):
                    matches = [item for item in bundle.infolist() if item.filename == 'signing/' + name]
                    if len(matches) != 1 or not 0 < matches[0].file_size <= limit:
                        raise ValueError
                    # Read only exact names, and never extract archive paths to disk.
                    entries.append(bundle.read(matches[0]))
        except (OSError, ValueError, RuntimeError, KeyError, NotImplementedError, zipfile.BadZipFile):
            raise SystemExit('Invalid private signing archive; see signing/README.md.') from None
    elif any((legacy / n).exists() or (legacy / n).is_symlink() for n in (KEY_NAME, PASSWORD_NAME)):
        entries = [private_bytes(legacy / KEY_NAME, 64 * 1024), private_bytes(legacy / PASSWORD_NAME, 1024)]
    else:
        raise SystemExit('Production signing files are missing. Refusing to generate a replacement key. '
                         'Restore the original archive from private Library; see signing/README.md.')
    key, password = destination / KEY_NAME, destination / PASSWORD_NAME
    for target, content in zip((key, password), entries):
        with os.fdopen(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as handle:
            handle.write(content)
    options = ['-keystore', str(key), '-storepass:file', str(password), '-alias', TRANSFER_ALIAS]
    try:
        certificate = subprocess.check_output(['keytool', '-exportcert', *options], stderr=subprocess.DEVNULL)
        if hashlib.sha256(certificate).hexdigest() != TRANSFER_CERT_SHA256:
            raise SystemExit('Production signing certificate does not match the established transfer identity.')
        # A certificate-only trust store is not a signer: prove the private key is usable.
        subprocess.run(['keytool', '-certreq', *options, '-keypass:file', str(password)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit('Cannot unlock the original signing key (check JDK, archive and password); see signing/README.md.') from None
    return key, password


def transfer_package_version(tools, apk):
    try:
        info = subprocess.check_output([tools / 'aapt', 'dump', 'badging', apk], text=True)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit('Transfer APK package could not be inspected.') from None
    package = re.match(r"package: name='([^']+)' versionCode='([0-9]+)'", info)
    if not package or package[1] != TRANSFER_PACKAGE:
        raise SystemExit('Wrong Android package for an installed Shift Control update.')
    return int(package[2])


def transfer_version(tools, apk):
    version = transfer_package_version(tools, apk)
    try:
        signature = subprocess.check_output(
            ['java', '-jar', tools / 'lib/apksigner.jar', 'verify', '--print-certs', apk], text=True)
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit('Transfer APK signature is invalid.') from None
    certs = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]+)$', signature, re.MULTILINE)
    if [cert.lower() for cert in certs] != [TRANSFER_CERT_SHA256]:
        raise SystemExit('Wrong production signing certificate for a Shift Control update.')
    return version


parser = argparse.ArgumentParser()
parser.add_argument('--sdk', default=os.environ.get('ANDROID_SDK_ROOT') or os.environ.get('ANDROID_HOME') or str(ROOT.parent / 'tools/android-sdk'))
parser.add_argument('--output', default=str(ROOT.parent / 'artifacts/Courier-Finance-1.7.44.apk'))
parser.add_argument('--variant', choices=('release', 'transferRelease'))
parser.add_argument('--test-signing', action='store_true', help='Use an isolated QA key; never suitable for app updates.')
parser.add_argument('--signing-archive', help='Private copy of the original signer archive (or COURIER_SIGNING_ARCHIVE).')
parser.add_argument('--check-signing', action='store_true', help='Check the production key and optional previous APK; do not build.')
parser.add_argument('--previous-apk', type=Path, help='Verify the authentic installed APK and require a higher versionCode.')
args = parser.parse_args()
args.variant = args.variant or ('release' if args.test_signing else 'transferRelease')
signing = ROOT / 'signing'
if args.test_signing:
    if args.signing_archive or args.check_signing or args.previous_apk:
        parser.error('Production signing options cannot be combined with --test-signing.')
    qa_signing = signing / 'qa'
    key = qa_signing / 'transfer-test.jks'
    password = qa_signing / 'password.txt'
    key_alias = 'courier-test'
else:
    if args.variant != 'transferRelease':
        parser.error('Production signing is only allowed for transferRelease.')
    private_dir = tempfile.TemporaryDirectory(prefix='courier-signer-')
    atexit.register(private_dir.cleanup)
    key, password = prepare_transfer_signer(args, Path(private_dir.name))
    key_alias = TRANSFER_ALIAS
    if args.check_signing and not args.previous_apk:
        print('Original Shift Control private key is usable; certificate SHA-256:', TRANSFER_CERT_SHA256)
        raise SystemExit(0)

sdk = Path(args.sdk).resolve()
platforms = [sdk / 'platforms/android-35/android.jar', sdk / 'android-35/android.jar']
platforms += sorted(sdk.glob('android-35-ext*/android.jar'))
android_jar = next((p for p in platforms if p.is_file()), None)
tools = next((p for p in [sdk / 'build-tools/35.0.0', sdk / 'android-15'] if (p / 'aapt').is_file()), None)
if args.check_signing:
    if tools is None:
        raise SystemExit('Install Android build-tools 35.0.0 to check --previous-apk; pass --sdk /path/to/sdk.')
    previous_version = transfer_version(tools, args.previous_apk.resolve())
    print('Original Shift Control private key is usable; certificate SHA-256:', TRANSFER_CERT_SHA256)
    print('Previous APK verified:', TRANSFER_PACKAGE, 'versionCode', previous_version)
    raise SystemExit(0)
if android_jar is None or tools is None:
    raise SystemExit('Install Android platform 35 and build-tools 35.0.0; pass --sdk /path/to/sdk.')
previous_version = transfer_version(tools, args.previous_apk.resolve()) if args.previous_apk else None
build = ROOT / 'build'
if build.exists(): shutil.rmtree(build)
subprocess.run(['python3', str(ROOT / 'tools/generate_forecast_worker.py')], check=True)
for path in ['assets/www', 'generated', 'classes', 'dex']: (build / path).mkdir(parents=True)
for path in (ROOT / 'web').iterdir():
    if path.is_file(): shutil.copy2(path, build / 'assets/www' / path.name)

def run(*parts):
    subprocess.run([str(p) for p in parts], check=True, cwd=ROOT)

uses_workmanager = any(
    'import androidx.work.' in source.read_text(encoding='utf-8')
    for source in (ROOT / 'android/src').rglob('*.java')
)
if uses_workmanager and (ROOT / 'app/build.gradle').is_file():
    gradle = shutil.which('gradle')
    if not gradle:
        raise SystemExit('This AndroidX build needs Gradle 8.9+. Install Gradle and retry.')
    if args.variant == 'transferRelease':
        task = ':app:assembleTransfer'
        gradle_apk = ROOT / 'app/build/outputs/apk/transfer/app-transfer-unsigned.apk'
    else:
        task = ':app:assembleRelease'
        gradle_apk = ROOT / 'app/build/outputs/apk/release/app-release-unsigned.apk'
    gradle_env = os.environ.copy()
    gradle_env['ANDROID_HOME'] = str(sdk)
    gradle_env['ANDROID_SDK_ROOT'] = str(sdk)
    subprocess.run([gradle, '--no-daemon', task], check=True, cwd=ROOT, env=gradle_env)
    if not gradle_apk.is_file():
        raise SystemExit(f'Gradle did not produce the expected unsigned APK: {gradle_apk}')
    shutil.copy2(gradle_apk, build / 'unsigned.apk')
else:
    run(tools / 'aapt', 'package', '-f', '-m', '--auto-add-overlay', '-M', ROOT / 'android/AndroidManifest.xml', '-S', ROOT / 'android/res', '-A', build / 'assets', '-I', android_jar, '-J', build / 'generated', '-F', build / 'resources.ap_')
    sources = list((ROOT / 'android/src').rglob('*.java')) + list((build / 'generated').rglob('*.java'))
    compiler = [shutil.which('javac')] if shutil.which('javac') else [shutil.which('java'), 'com.sun.tools.javac.Main']
    run(*compiler, '-encoding', 'UTF-8', '--release', '8', '-classpath', android_jar, '-d', build / 'classes', *sources)
    run('java', '-cp', tools / 'lib/d8.jar', 'com.android.tools.r8.D8', '--lib', android_jar, '--min-api', '26', '--output', build / 'dex', *sorted((build / 'classes').rglob('*.class')))
    shutil.copy2(build / 'resources.ap_', build / 'unsigned.apk')
    with zipfile.ZipFile(build / 'unsigned.apk', 'a', compression=zipfile.ZIP_DEFLATED) as apk:
        apk.write(build / 'dex/classes.dex', 'classes.dex')
run(tools / 'zipalign', '-f', '4', build / 'unsigned.apk', build / 'aligned.apk')

if args.test_signing:
    qa_signing.mkdir(mode=0o700, parents=True, exist_ok=True)
    if key.is_file() != password.is_file():
        raise SystemExit('Incomplete QA signing files. Remove only the test signer under signing/qa/ and retry.')
    if not key.is_file():
        password.write_text(secrets.token_urlsafe(32))
        password.chmod(0o600)
        run('keytool', '-genkeypair', '-keystore', key, '-storepass:file', password, '-keypass:file', password, '-alias', key_alias, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Courier Finance QA, OU=Test Only, O=Courier Finance', '-noprompt')
        key.chmod(0o600)
output = Path(args.output).resolve()
if not args.test_signing:
    expected_version = transfer_package_version(tools, build / 'aligned.apk')
    if previous_version is not None and expected_version <= previous_version:
        raise SystemExit('The update must have a higher versionCode than the installed release.')
signed = build / 'signed.apk'
run('java', '-jar', tools / 'lib/apksigner.jar', 'sign', '--ks', key, '--ks-key-alias', key_alias, '--ks-pass', 'file:' + str(password), '--out', signed, build / 'aligned.apk')
if args.test_signing:
    run('java', '-jar', tools / 'lib/apksigner.jar', 'verify', '--verbose', signed)
else:
    if transfer_version(tools, signed) != expected_version:
        raise SystemExit('Unexpected versionCode change during signing.')
run(tools / 'zipalign', '-c', '4', signed)
# Only expose a complete, verified file at the download path.
output.parent.mkdir(parents=True, exist_ok=True)
staged = output.with_suffix('.apk.staging')
with signed.open('rb') as source, staged.open('wb') as target:
    shutil.copyfileobj(source, target)
    target.flush()
    os.fsync(target.fileno())
os.replace(staged, output)
with zipfile.ZipFile(output) as apk:
    assert apk.testzip() is None
assert output.read_bytes() == signed.read_bytes()
print('APK:', output, 'bytes:', output.stat().st_size)
