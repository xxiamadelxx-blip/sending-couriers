#!/usr/bin/env python3
"""Keep synthetic local records through a same-signer transfer-package update."""
import argparse
import json
from pathlib import Path
import re
import subprocess

import emulator_smoke as device
from xlsx_import_smoke import choose_download, exported_state

parser = argparse.ArgumentParser()
parser.add_argument('--old', type=Path, required=True)
parser.add_argument('--new', type=Path, required=True)
parser.add_argument('--release-pair', choices=('1.7.36-to-1.7.37', '1.7.37-to-1.7.38',
                             '1.7.37-to-1.7.39', '1.7.38-to-1.7.39', '1.7.39-to-1.7.40', '1.7.40-to-1.7.41', '1.7.41-to-1.7.42', '1.7.42-to-1.7.43', '1.7.43-to-1.7.44', '1.7.44-to-1.7.45', '1.7.44-to-1.7.46', '1.7.46-to-1.7.47', '1.7.47-to-1.7.48', '1.7.48-to-1.7.49', '1.7.50-to-1.7.51', '1.7.50-to-1.7.52', '1.7.51-to-1.7.52', '1.7.52-to-1.7.53', '1.7.53-to-1.7.54', '1.7.53-to-1.7.55', '1.7.53-to-1.7.56', '1.7.53-to-1.7.57', '1.7.53-to-2.0.0-alpha.1', '1.7.56-to-2.0.0-alpha.1', '1.7.57-to-2.0.0-alpha.1', '1.7.57-to-2.0.0-alpha.2'),
                    default='1.7.36-to-1.7.37',
                    help='Select the exact authentic releases to check before installation.')
parser.add_argument('--release-build-tools', type=Path,
                    help='Verify both production signatures with aapt and apksigner before running.')
parser.add_argument('--any-original-signed-pair', action='store_true',
                    help='Allow a new release version when both APKs use the pinned original signer and the candidate code increases.')
parser.add_argument('--home-timeout-seconds', type=int, choices=range(45, 181),
                    default=45, metavar='45..180',
                    help='Allow a bounded additional wait on slow software emulators.')
args = parser.parse_args()

device.PACKAGE = 'ru.courier.finance.transfer'
if device.adb('shell', 'getprop', 'ro.kernel.qemu').strip() != '1':
    parser.error('Use a disposable Android emulator, not a physical phone.')
installed = device.adb('shell', 'pm', 'path', device.PACKAGE, check=False)
if any(line.startswith('package:') for line in installed.splitlines()):
    parser.error('Use a fresh emulator with no transfer package installed.')

if args.release_build_tools:
    expected_fingerprint = 'eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1'
    versions = {
        '1.7.36-to-1.7.37': (('1.7.36', 50), ('1.7.37', 51)),
        '1.7.37-to-1.7.38': (('1.7.37', 51), ('1.7.38', 52)),
        '1.7.37-to-1.7.39': (('1.7.37', 51), ('1.7.39', 53)),
        '1.7.38-to-1.7.39': (('1.7.38', 52), ('1.7.39', 53)),
        '1.7.39-to-1.7.40': (('1.7.39', 53), ('1.7.40', 54)),
        '1.7.40-to-1.7.41': (('1.7.40', 54), ('1.7.41', 55)),
        '1.7.41-to-1.7.42': (('1.7.41', 55), ('1.7.42', 56)),
        '1.7.42-to-1.7.43': (('1.7.42', 56), ('1.7.43', 57)),
        '1.7.44-to-1.7.45': (('1.7.44', 58), ('1.7.45', 59)),
        '1.7.44-to-1.7.46': (('1.7.44', 58), ('1.7.46', 60)),
        '1.7.46-to-1.7.47': (('1.7.46', 60), ('1.7.47', 61)),
        '1.7.47-to-1.7.48': (('1.7.47', 61), ('1.7.48', 62)),
        '1.7.48-to-1.7.49': (('1.7.48', 62), ('1.7.49', 63)),
        '1.7.50-to-1.7.51': (('1.7.50', 64), ('1.7.51', 65)),
        '1.7.50-to-1.7.52': (('1.7.50', 64), ('1.7.52', 66)),
        '1.7.51-to-1.7.52': (('1.7.51', 65), ('1.7.52', 66)),
        '1.7.52-to-1.7.53': (('1.7.52', 66), ('1.7.53', 67)),
        '1.7.53-to-1.7.54': (('1.7.53', 67), ('1.7.54', 68)),
        '1.7.53-to-1.7.55': (('1.7.53', 67), ('1.7.55', 69)),
        '1.7.53-to-1.7.56': (('1.7.53', 67), ('1.7.56', 70)),
        '1.7.53-to-1.7.57': (('1.7.53', 67), ('1.7.57', 71)),
        '1.7.53-to-2.0.0-alpha.1': (('1.7.53', 67), ('2.0.0-alpha.1', 72)),
        '1.7.56-to-2.0.0-alpha.1': (('1.7.56', 70), ('2.0.0-alpha.1', 72)),
        '1.7.57-to-2.0.0-alpha.2': (('1.7.57', 71), ('2.0.0-alpha.2', 73)),
        '1.7.57-to-2.0.0-alpha.1': (('1.7.57', 71), ('2.0.0-alpha.1', 72)),
        '1.7.43-to-1.7.44': (('1.7.43', 57), ('1.7.44', 58)),
    }
    if args.any_original_signed_pair:
        expected_pair = None
    else:
        expected_pair = versions[args.release_pair]
    actual_pair = []
    for index, apk in enumerate((args.old, args.new)):
        apk = apk.resolve()
        badging = subprocess.check_output(
            [args.release_build_tools / 'aapt', 'dump', 'badging', apk], text=True)
        match = re.match(
            r"package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'", badging)
        if not match or match[1] != device.PACKAGE:
            parser.error(f'Wrong transfer package for {apk.name}.')
        actual_pair.append((match[3], int(match[2])))
        if expected_pair is not None and actual_pair[-1] != expected_pair[index]:
            version, code = expected_pair[index]
            parser.error(f'Wrong transfer version for {apk.name}: expected {version}/{code}.')
        signer = subprocess.check_output(
            [args.release_build_tools / 'apksigner', 'verify', '--print-certs', apk], text=True)
        digests = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]+)$',
                             signer, flags=re.MULTILINE)
        if [digest.lower() for digest in digests] != [expected_fingerprint]:
            parser.error(f'Wrong production signing certificate for {apk.name}.')
    if args.any_original_signed_pair and actual_pair[1][1] <= actual_pair[0][1]:
        parser.error('The new transfer APK versionCode must exceed the signed baseline.')


def launch_transfer():
    """Resolve the installed transfer variant's real launcher component."""
    output = device.adb(
        'shell', 'cmd', 'package', 'resolve-activity', '--brief',
        '-a', 'android.intent.action.MAIN',
        '-c', 'android.intent.category.LAUNCHER',
        '-p', device.PACKAGE,
    )
    device.ACTIVITY = next(
        (line.strip() for line in output.splitlines()
         if line.strip().startswith(device.PACKAGE + '/')),
        None,
    )
    assert device.ACTIVITY, f"No launcher activity resolved for {device.PACKAGE}: {output}"
    device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
device.OUT = device.ROOT / 'qa-results' / 'ui-transfer-upgrade'
device.OUT.mkdir(parents=True, exist_ok=True)

# The UI matrix ends at 200% font scale; start this independent flow at baseline.
device.adb('shell', 'wm', 'size', '1080x2400')
device.adb('shell', 'wm', 'density', '480')
device.adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')

device.adb('install', str(args.old.resolve()))
launch_transfer()
device.wait_home(args.home_timeout_seconds)
# The installed default is dark. Change a real setting through the old app and
# require the new app to read it, rather than only testing the default.
device.tap_node('Включить дневную тему')
device.wait_node('Включить ночную тему')
device.add_slot(hours=4, orders=8, reward=1200)
device.tap_node('Период')
device.tap_visible_node('Записи периода')
def assert_slot_visible(root, phase):
    """Check the same factual slot across either old inline or new split labels.

    Values remain independently strict: 4 actual hours, exactly 8 orders,
    and the recorded 1200-ruble reward. Styling cannot alter these facts.
    """
    visible = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in root.iter('node'))).casefold()
    assert re.search(r'(?<!\d)4\s*ч\b', visible), f"{phase}: 4 hours missing: {visible}"
    assert re.search(r'(?<!\d)8\s+заказов\b', visible), f"{phase}: 8 orders missing: {visible}"
    assert re.search(r'(?<!\d)1\s*200\s*₽', visible), f"{phase}: reward 1200 RUB missing: {visible}"


assert_slot_visible(device.dump('before-update'), 'before-update')

# Add one clearly synthetic morning forecast and its later evaluation through
# the app's normal JSON import path. This tests journal retention only; it is
# not historical accuracy evidence.
name = 'Courier-QA-forecast-journal.json'
fixture = device.OUT / name
generated = subprocess.run(
    ['node', str(device.ROOT / 'qa' / 'make_forecast_journal_backup.mjs'), str(fixture)],
    check=True, text=True, capture_output=True,
)
expected_journal = json.loads(generated.stdout)
assert expected_journal['synthetic'] is True and expected_journal['accuracyEvaluated'] is False
remote = '/sdcard/Download/' + name
device.adb('push', str(fixture), remote)
device.adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
           '-d', 'file://' + remote)
device.tap_visible_node('Импорт JSON')
choose_download(name, 'Импорт данных')
device.tap_node('Импортировать')
device.wait_node('История', 20)

# Store a non-default Forecast duration in the installed old version. The
# transfer check must prove this user choice survives the update as well.
device.tap_node('Прогноз')
initial_plan = device.dump('forecast-duration-before-adjustment')
initial_plan_values = [n.get('text', '') for n in initial_plan.iter('node')
                       if n.get('class') == 'android.widget.EditText']
assert len(initial_plan_values) == 2, initial_plan_values
initial_active_hours = float(initial_plan_values[0].replace(',', '.'))
device.set_forecast_active_hours(initial_active_hours, 6.5)
before_plan = device.dump('forecast-duration-before-update')
before_plan_values = [n.get('text', '') for n in before_plan.iter('node')
                      if n.get('class') == 'android.widget.EditText']
assert len(before_plan_values) == 2 and [float(v.replace(',', '.')) for v in before_plan_values] == [6.5, 14], before_plan_values


def journal_rows(state):
    forecast = state.get('forecast', {})
    snapshot = next((row for row in forecast.get('snapshots', [])
                     if row.get('id') == expected_journal['snapshotId']), None)
    evaluation = next((row for row in forecast.get('evaluations', [])
                       if row.get('id') == expected_journal['evaluationId']), None)
    assert snapshot is not None, 'The original morning forecast is missing from the exported state'
    assert evaluation is not None, 'The forecast evaluation is missing from the exported state'
    return snapshot, evaluation


saved_before = exported_state()
before_snapshot, before_evaluation = journal_rows(saved_before)
before_plan_config = saved_before.get('forecast', {}).get('weekConfig') or {}
assert before_plan_config.get('workingMin') == 390, 'Old app did not save the selected 6.5-hour plan'
assert saved_before.get('settings', {}).get('theme') == 'light', 'The light theme fixture is missing'
assert saved_before['settings'].get('soundEnabled') is False, 'Sound preference fixture is missing'
assert saved_before['settings'].get('hapticsEnabled') is False, 'Haptics preference fixture is missing'

# Android rejects this update if the signing certificate or package changes.
device.adb('install', '-r', str(args.new.resolve()))
device.adb('shell', 'am', 'force-stop', device.PACKAGE)
launch_transfer()
device.wait_home(args.home_timeout_seconds)
device.wait_node('Включить ночную тему')
device.screenshot('after-update-retained-theme')
device.tap_node('Прогноз')
device.wait_node('Импортировать отчёт', 20)
after_plan = device.dump('forecast-duration-after-update')
after_plan_values = [n.get('text', '') for n in after_plan.iter('node')
                     if n.get('class') == 'android.widget.EditText']
assert len(after_plan_values) == 2 and [float(v.replace(',', '.')) for v in after_plan_values] == [6.5, 14], after_plan_values
device.tap_node('Период')
device.tap_visible_node('Записи периода')
assert_slot_visible(device.dump('after-update'), 'after-update')
device.screenshot('after-update')

# Verify the *persisted facts*, not just presentation. Read the backup using
# the same Android DocumentsUI workflow available to the courier.
saved = exported_state()
assert saved.get('settings', {}).get('theme') == 'light', 'Upgrade changed the saved theme'
assert saved.get('settings', {}).get('soundEnabled') is False, 'Upgrade changed sound preference'
assert saved.get('settings', {}).get('hapticsEnabled') is False, 'Upgrade changed haptics preference'
after_plan_config = saved.get('forecast', {}).get('weekConfig') or {}
assert after_plan_config.get('workingMin') == 390, 'Upgrade changed the selected 6.5-hour plan'
entries = saved.get('entries')
assert isinstance(entries, list) and len(entries) == 1, (
    f"Upgrade must preserve exactly one synthetic slot, got {len(entries) if isinstance(entries, list) else 'invalid'}"
)
slot = entries[0]
for key, expected in [('dailyHours', 4), ('dailyOrders', 8), ('reward', 1200)]:
    assert slot.get(key) == expected, f"Upgrade changed persisted {key}: {slot.get(key)} != {expected}"
after_snapshot, after_evaluation = journal_rows(saved)
assert after_snapshot == before_snapshot, 'Upgrade changed the original forecast snapshot'
assert after_evaluation == before_evaluation, 'Upgrade changed the forecast evaluation'
(device.OUT / 'forecast-journal-retention.json').write_text(json.dumps({
    'result': 'PASS', 'synthetic': True, 'accuracyEvaluated': False,
    'updatePair': args.release_pair,
    'upgradeSigner': 'production' if args.release_build_tools else 'QA only',
    'snapshotId': expected_journal['snapshotId'], 'evaluationId': expected_journal['evaluationId'],
    'snapshotCentral': after_snapshot['central'], 'fact': after_evaluation['fact'],
    'signedError': after_evaluation['signedError'],
    'forecastPlanWorkingMin': after_plan_config['workingMin'],
    'settings': {'theme': saved['settings']['theme'], 'soundEnabled': saved['settings']['soundEnabled'],
                 'hapticsEnabled': saved['settings']['hapticsEnabled']},
    'entries': len(entries),
}, ensure_ascii=False, indent=2), encoding='utf-8')
kind = 'production signer' if args.release_build_tools else 'QA signer'
print(f'PASS: {kind} upgrade retained settings, one slot, and the original forecast journal; synthetic only')
