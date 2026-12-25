#!/usr/bin/env python3
"""Capture a fresh, synthetic-only Android UI audit; never ship the test signer."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

import emulator_smoke as device
from empty_state_contract import assert_empty_home, assert_empty_history, assert_empty_backup
from xlsx_import_smoke import choose_download, exported_state
from a11y_layout_matrix import action_above_navigation, edit_text_value, ensure_labelled_target

FORECAST_STEP_MINUTES = 30

parser = argparse.ArgumentParser()
parser.add_argument('--apk', type=Path, required=True)
parser.add_argument('--phase', choices=['before', 'after'], required=True)
parser.add_argument('--focus', choices=['full', 'delta', 'content', 'forecast'], default='full')
args = parser.parse_args()
# Keep before snapshots compatible with the older Settings copy.
SETTINGS_RATE_LABEL = 'Ставка за час'
out = device.ROOT / 'qa-results' / ('ui-' + args.phase)
out.mkdir(parents=True, exist_ok=True)
device.OUT = out
checks = []
missing_content = []
raw_dump = device.dump


def stable_dump(name):
    for attempt in range(3):
        try:
            device.adb('shell', 'rm', '-f', '/sdcard/window.xml')
            return raw_dump(name)
        except (ET.ParseError, RuntimeError) as error:
            (out / f'{name}-attempt-{attempt+1}-error.txt').write_text(str(error))
            raw = out / (name + '.xml')
            if raw.exists():
                (out / f'{name}-parse-attempt-{attempt+1}.txt').write_text(raw.read_text())
            if attempt == 2:
                raise
            time.sleep(.5)


device.dump = stable_dump


def capture(name):
    root = device.dump(name)
    device.screenshot(name)
    targets = []
    for n in root.iter('node'):
        bounds = list(map(int, re.findall(r'\d+', n.get('bounds', ''))))
        if n.get('clickable') == 'true' and len(bounds) == 4 and bounds[2] > bounds[0]:
            targets.append({'label': n.get('text') or n.get('content-desc'), 'bounds': bounds,
                            'widthDp': (bounds[2] - bounds[0]) / 3,
                            'heightDp': (bounds[3] - bounds[1]) / 3})
    checks.append({'screen': name, 'status': 'CAPTURED', 'targets': targets})
    return root


def node_bounds(node):
    return list(map(int, re.findall(r'\d+', node.get('bounds', '')))) if node is not None else []


def verify_add_center(root):
    plus = node_bounds(device.find_node(root, 'Добавить слот'))
    view = node_bounds(next((node for node in root.iter('node')
                            if node.get('class') == 'android.webkit.WebView'), None))
    assert len(plus) == len(view) == 4 and plus[2] - plus[0] >= 144, 'Add control missing'
    assert abs((plus[0] + plus[2]) - (view[0] + view[2])) <= 6, (
        f'Add control off WebView horizontal center: plus={plus}, view={view}')
    assert view[1] < plus[1] < plus[3] <= view[3], f'Add control outside WebView: {plus}'


def verify_return_to_tax_field(suffix):
    """Switch to another real Activity; no tap or re-selection after return."""
    label = 'Налог'
    def tax(root):
        nodes = list(root.iter('node'))
        edit = next((n for n in nodes if n.get('class') == 'android.widget.EditText'
                     and n.get('content-desc') == label), None)
        if edit is not None:
            return edit
        for i, n in enumerate(nodes):
            if n.get('text') != label:
                continue
            for other in nodes[i + 1:]:
                if other.get('text') in ('Комиссия парка', 'Чаевые', 'Отдельные бонусы'):
                    break
                if other.get('class') == 'android.widget.EditText':
                    return other
        return None
    root = device.dump(f'return-tax-start-{suffix}')
    original_view = node_bounds(next(n for n in root.iter('node')
                                    if n.get('class') == 'android.webkit.WebView'))
    for i in range(7):
        field = tax(root)
        b = node_bounds(field)
        save = node_bounds(device.find_node(root, 'Сохранить слот'))
        if len(b) == len(save) == 4 and b[2] > b[0] and b[3] - b[1] >= 100 and b[3] <= save[1]:
            break
        x = (original_view[0]+original_view[2])//2
        device.adb('shell', 'input', 'swipe', str(x), '1630', str(x), '900', '330')
        root = device.dump(f'return-tax-scroll-{suffix}-{i}')
    else:
        raise AssertionError('Tax input not visible before app switch')
    device.adb('shell','input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2))
    device.adb('shell','input','text','123')
    device.adb('shell','input','keycombination','113','29') # Ctrl+A
    before = capture(f'return-tax-before-{suffix}')
    field = tax(before)
    assert field is not None and field.get('text') == '123' and field.get('focused') == 'true', 'Synthetic tax setup failed'
    before_view = node_bounds(next(n for n in before.iter('node') if n.get('class') == 'android.webkit.WebView'))
    assert before_view[3] < original_view[3]-200, 'Keyboard was not visible before switching'
    device.adb('shell','am','start','-W','-a','android.settings.SETTINGS')
    device.adb('shell','am','start','-W','-n',device.ACTIVITY)
    after = None
    for i in range(6):
        after = device.dump(f'return-tax-focus-{suffix}-{i}')
        field = tax(after)
        web_node = next((n for n in after.iter('node') if n.get('class') == 'android.webkit.WebView'), None)
        wb = node_bounds(web_node)
        if field is not None and field.get('focused') == 'true' and len(wb) == 4 and wb[3] < original_view[3]-200:
            break
    else:
        raise AssertionError('Tax input or keyboard was lost on return')
    assert field.get('text') == '123', 'Tax text changed while away'
    assert device.find_node(after, 'Сохранить слот') is not None, 'Slot form did not survive app switch'
    # Typing without another tap must REPLACE the prior selection, not append.
    device.adb('shell','input','text','95')
    field = tax(capture(f'return-tax-replaced-{suffix}'))
    assert field is not None and field.get('text') == '95', 'Selected digits were not preserved on return'
    device.adb('shell','input','keyevent','4')
    print('PASS: Android app switch retained slot tax, focus, selection and keyboard', flush=True)


def scroll_forecast_to_top(attempts=8):
    """Scroll back to the forecast header before checking earlier controls."""
    for attempt in range(attempts):
        root = device.dump(f'font-2.0-forecast-top-{attempt}')
        heading = device.find_node(root, 'Прогноз')
        nav = device.find_node(root, 'Главная')
        hb = list(map(int, re.findall(r'\d+', heading.get('bounds', '')))) if heading is not None else []
        nb = list(map(int, re.findall(r'\d+', nav.get('bounds', '')))) if nav is not None else []
        if (len(hb) == len(nb) == 4 and hb[2] > hb[0] and hb[3] > hb[1]
                and hb[1] >= 0 and hb[3] <= nb[1]):
            return root
        scroll = next((n for n in root.iter('node') if n.get('scrollable') == 'true'
                       and n.get('class') != 'android.widget.HorizontalScrollView'), None)
        if scroll is None:
            scroll = next(n for n in root.iter('node') if n.get('class') == 'android.webkit.WebView')
        sb = list(map(int, re.findall(r'\d+', scroll.get('bounds', ''))))
        assert len(sb) == 4, 'Forecast scroll area missing at 200%'
        nav_top = nb[1] if len(nb) == 4 else sb[3]
        top, bottom = max(sb[1], 0), min(sb[3], nav_top - 16)
        assert bottom - top >= 96, 'Forecast scroll area missing at 200%'
        x = (sb[0] + sb[2]) // 2
        device.adb('shell', 'input', 'swipe', str(x), str(top + (bottom-top)//4),
                   str(x), str(top + (bottom-top)*3//4), '450')
    raise AssertionError('Forecast header did not return into view after upward scroll')


def scroll_forecast_action_into_view(label, attempts=8):
    """Scroll toward later forecast content until one action has a safe hitbox."""
    for attempt in range(attempts):
        root = device.dump(f'font-2.0-action-{attempt}')
        node = device.find_node(root, label)
        nav = device.find_node(root, 'Главная')
        bounds = list(map(int, re.findall(r'\d+', node.get('bounds', '')))) if node is not None else []
        nav_bounds = list(map(int, re.findall(r'\d+', nav.get('bounds', '')))) if nav is not None else []
        if (len(bounds) == len(nav_bounds) == 4 and bounds[2] > bounds[0]
                and bounds[3] > bounds[1] and bounds[0] >= 0 and bounds[1] >= 0
                and bounds[3] <= nav_bounds[1]):
            assert bounds[2] - bounds[0] >= 144 and bounds[3] - bounds[1] >= 144, (
                f'200% forecast action below 48dp: {label} {bounds}'
            )
            return root
        scroll = next((n for n in root.iter('node') if n.get('scrollable') == 'true'
                       and n.get('class') != 'android.widget.HorizontalScrollView'), None)
        if scroll is None:
            scroll = next(n for n in root.iter('node') if n.get('class') == 'android.webkit.WebView')
        sb = list(map(int, re.findall(r'\d+', scroll.get('bounds', ''))))
        assert len(sb) == 4, 'Forecast scroll area missing at 200%'
        nav_top = nav_bounds[1] if len(nav_bounds) == 4 else sb[3]
        top, bottom = max(sb[1], 0), min(sb[3], nav_top - 16)
        assert bottom - top >= 96, 'Forecast scroll area missing at 200%'
        x = (sb[0] + sb[2]) // 2
        device.adb('shell', 'input', 'swipe', str(x), str(top + (bottom-top)*3//4),
                   str(x), str(top + (bottom-top)//4), '450')
    raise AssertionError(f'200% forecast action did not enter the viewport: {label}')


def capture_startup(mode):
    """Keep several unaltered Android frames from a real cold start for visual review."""
    device.adb('shell', 'am', 'force-stop', device.PACKAGE)
    device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
    for index in range(5):
        (out / f'startup-{mode}-{index}.png').write_bytes(
            device.adb('exec-out', 'screencap', '-p', binary=True))
        time.sleep(.15)
    device.wait_home(45)
    if mode == 'dark':
        # Capture the actual launcher label and icon after a clean install.
        device.adb('shell', 'input', 'keyevent', '3')
        time.sleep(.8)
        sizes = re.findall(r'(\d+)x(\d+)', device.adb('shell', 'wm', 'size'))
        assert sizes, 'Could not determine Android launcher screen size'
        width, height = map(int, sizes[-1])
        device.adb('shell', 'input', 'swipe', str(width//2), str(int(height*.94)),
                   str(width//2), str(int(height*.28)), '450')
        time.sleep(1)
        drawer = device.dump('launcher-app-drawer-steady-income')
        device.screenshot('launcher-app-drawer-steady-income')
        assert device.find_node(drawer, 'Steady Income') is not None, (
            'Steady Income was not visible in the Android app drawer')
        device.tap_node('Steady Income')
        device.wait_home(45)


def durations(root):
    return [float(n.get('text', '').replace(',', '.')) for n in root.iter('node')
            if n.get('class') == 'android.widget.EditText']


def set_active_hours_with_controls(target, label_prefix):
    """Use visible 30-minute steppers until the requested active duration is shown."""
    for attempt in range(48):
        values = durations(device.dump(f'{label_prefix}-{attempt}'))
        assert len(values) == 2, f'Expected two visible forecast durations, got {values}'
        current = values[0]
        if current == target:
            return
        delta_steps = (current - target) * 2
        assert delta_steps.is_integer(), (
            f'Active duration is not reachable with half-hour controls: {current} → {target}')
        action = 'минус' if current > target else 'плюс'
        device.tap_node(f'Активные часы: {action} {FORECAST_STEP_MINUTES} минут')
    raise AssertionError(f'Could not set active hours to {target} via visible 30-minute controls')


def theme(name):
    device.ensure_theme(name)


def tap_payment_tab(label, previous):
    root = device.dump('payment-current')
    node = device.find_node(root, label)
    bounds = list(map(int, re.findall(r'\d+', node.get('bounds', '')))) if node is not None else []
    width = int(re.findall(r'\d+', device.adb('shell', 'wm', 'size'))[-2])
    if len(bounds) != 4 or bounds[2] <= bounds[0] or bounds[0] >= width:
        anchor = device.find_node(root, previous)
        assert anchor is not None, 'Payment tab anchor missing: ' + previous
        b = list(map(int, re.findall(r'\d+', anchor.get('bounds', ''))))
        device.adb('shell', 'input', 'swipe', str(int(width * .8)), str((b[1]+b[3])//2),
                   str(int(width * .2)), str((b[1]+b[3])//2), '400')
    device.tap_node(label)


def preview_json_import(suffix):
    """Open a synthetic JSON file through Android DocumentsUI, then cancel."""
    name = 'Courier-QA-import-preview.json'
    device.tap_node('Импорт JSON')
    time.sleep(2)
    root = device.dump('json-import-picker-current')
    if device.find_node(root, name) is None:
        destination = device.find_node(root, 'Downloads') or device.find_node(root, 'Загрузки')
        if destination is None:
            menu = next((n for n in root.iter('node') if n.get('content-desc', '')
                         in ('Show roots', 'Показать меню навигации')), None)
            assert menu is not None, 'JSON picker has no Downloads or root menu'
            bounds = list(map(int, re.findall(r'\d+', menu.get('bounds', ''))))
            device.adb('shell', 'input', 'tap', str((bounds[0]+bounds[2])//2),
                       str((bounds[1]+bounds[3])//2))
            root = device.dump('json-import-picker-roots')
            destination = device.find_node(root, 'Downloads') or device.find_node(root, 'Загрузки')
            assert destination is not None, 'JSON picker Downloads root missing'
        bounds = list(map(int, re.findall(r'\d+', destination.get('bounds', ''))))
        device.adb('shell', 'input', 'tap', str((bounds[0]+bounds[2])//2),
                   str((bounds[1]+bounds[3])//2))
    device.pick_document(name, 'Импорт данных')
    opened = capture(f'import-dialog-{suffix}')
    for label in ('Импортировать', 'Отмена'):
        assert device.find_node(opened, label) is not None, f'Import action missing: {label}'
    device.tap_node('Отмена')
    device.wait_node('Пока нет записей', 20)


def verify_offline_forecast_calculation():
    """Verify a numeric result in the real Android UI with synthetic facts, offline."""
    name = 'Courier-QA-offline-forecast.json'
    fixture = out / name
    generated = subprocess.run(
        ['node', str(device.ROOT / 'qa' / 'make_offline_forecast_fixture.mjs'), str(fixture)],
        check=True, text=True, capture_output=True,
    )
    expected = json.loads(generated.stdout)
    assert expected['synthetic'] is True and expected['accuracyEvaluated'] is False
    assert expected['forecast'] == 8 and expected['comparableDays'] == 3

    # Reset only the disposable QA package so the persisted slider settings
    # from earlier checks cannot change the active-hours input for this fixture.
    device.adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
    device.adb('shell', 'wm', 'size', '1080x2400')
    device.adb('shell', 'am', 'force-stop', device.PACKAGE)
    device.adb('shell', 'pm', 'clear', device.PACKAGE)
    device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
    device.wait_home(45)
    remote = '/sdcard/Download/' + name
    device.adb('push', str(fixture), remote)
    device.adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
               '-d', 'file://' + remote)

    device.tap_node('Прогноз')
    device.wait_node('Прогноз', 20)
    device.tap_visible_node('Точность прогноза')
    device.wait_node('Точность прогноза', 20)
    device.tap_visible_node('История и импорт')
    device.wait_node('Загрузить историю XLSX / JSON', 20)
    device.tap_node('Загрузить историю XLSX / JSON')
    choose_download(name, 'Импортировать отчёт')
    root, _ = device.wait_node('8 заказов', 45)
    assert device.find_node(root, 'Импортировать отчёт') is not None, (
        'Forecast result appeared outside the forecast screen'
    )
    capture('offline-forecast-calculated-synthetic')
    evidence = {
        'status': 'PASS',
        'device': 'Android 35 WebView UI',
        'network': 'airplane mode; Wi-Fi and mobile data disabled',
        'visibleForecast': expected['forecast'],
        'visibleText': '8 заказов',
        'comparables': expected['comparableDays'],
        'modelVersion': expected['modelVersion'],
        'synthetic': True,
        'accuracyEvaluated': False,
        'note': 'Functional offline calculation only; not evidence of real-history forecast accuracy.',
    }
    (out / 'offline-forecast-functional.json').write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8'
    )
    checks.append({'check': 'offline forecast calculation', 'status': 'PASS', **evidence})
    print('OFFLINE FORECAST FUNCTIONAL CHECK PASS (synthetic data; accuracy not evaluated)', flush=True)


def main():
    assert args.apk.is_file()
    # This dedicated CI emulator contains only facts created by these QA scripts.
    device.adb('uninstall', device.PACKAGE, check=False)
    device.adb('shell', 'wm', 'size', '1080x2400')
    device.adb('shell', 'wm', 'density', '480')
    device.adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
    device.adb('install', str(args.apk.resolve()))
    device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
    device.wait_home(45)
    if args.phase == 'after' and args.focus == 'forecast':
        verify_offline_forecast_calculation()
        logs = device.adb('logcat', '-d', '-t', '4000')
        (out / 'logcat.txt').write_text(logs)
        assert not re.search(r'FATAL EXCEPTION:[\s\S]{0,300}ru\.courier\.finance', logs)
        return
    if args.phase == 'after' and args.focus == 'full':
        capture_startup('dark')
        theme('light')
        capture_startup('light')
        theme('dark')
        name = 'Courier-QA-import-preview.json'
        fixture = out / name
        fixture.write_text(json.dumps({
            'schemaVersion': 4,
            'entries': [{'id': f'qa-import-{i}', 'date': f'2026-10-{16+i:02d}',
                         'dailyHours': 4, 'dailyOrders': 8, 'reward': 1200}
                        for i in range(7)],
            'closures': {}
        }))
        device_path = '/sdcard/Download/' + name
        device.adb('push', str(fixture), device_path)
        fixture.unlink()
        device.adb('shell', 'am', 'broadcast', '-a',
                   'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
                   '-d', 'file://' + device_path)
        # Independent native empty-state acceptance: all width/theme layouts
        # before creating any synthetic facts. An abandoned form must remain
        # empty after history navigation and after Android force-stop.
        for width, size in [(360, '1080x2400'), (390, '1170x2532')]:
            device.adb('shell', 'wm', 'size', size)
            for mode in ('dark', 'light'):
                theme(mode)
                suffix = f'{width}-{mode}'
                assert_empty_home(capture(f'00-empty-home-{suffix}'))
                device.tap_node('Добавить первый слот')
                device.wait_node('Сохранить слот')
                capture(f'00-empty-form-{suffix}')
                device.tap_node('Отмена')
                # A cancelled form navigates to History, not directly Home.
                # The Home button exists on both screens, so its presence alone
                # was never proof that the navigation actually completed.
                device.wait_node('Пока нет записей', 20)
                assert_empty_history(capture(f'00-empty-cancelled-history-{suffix}'))
                device.tap_node('Главная')
                device.wait_node('Смена ещё не записана', 20)
                assert_empty_home(capture(f'00-empty-cancelled-{suffix}'))
                device.tap_node('Период')
                device.tap_visible_node('Записи периода')
                device.wait_node('Пока нет записей', 20)
                assert_empty_history(capture(f'00-empty-history-{suffix}'))
                preview_json_import(suffix)
                device.tap_node('Главная')
                device.wait_node('Смена ещё не записана', 20)
        # The XML screen alone cannot prove an empty native database. Save the
        # actual user-facing Android JSON backup before and after force-stop.
        # Only the entry count enters QA artifacts, never the exported data.
        backup_result = {'result': 'FAIL', 'source': 'native Android DocumentsUI JSON backup',
                         'synthetic': True, 'beforeRestartEntries': None,
                         'afterRestartEntries': None}
        try:
            backup_result['beforeRestartEntries'] = assert_empty_backup(exported_state())
            device.tap_node('Главная')
            device.wait_node('Смена ещё не записана', 20)
            device.adb('shell', 'am', 'force-stop', device.PACKAGE)
            device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
            device.wait_home(30)
            device.wait_node('Смена ещё не записана', 20)
            assert_empty_home(capture('00-empty-after-restart-390-light'))
            backup_result['afterRestartEntries'] = assert_empty_backup(exported_state())
            backup_result['result'] = 'PASS'
        finally:
            (out / '00-empty-json-backup-result.json').write_text(
                json.dumps(backup_result, ensure_ascii=False, indent=2))
        device.tap_node('Главная')
        device.wait_node('Смена ещё не записана', 20)
        device.adb('shell', 'wm', 'size', '1080x2400')
        theme('dark')
    else:
        empty_root = capture('00-empty-home-360-dark')
        assert device.find_node(empty_root, 'Смена ещё не записана') is not None, 'Empty state heading missing'
        assert device.find_node(empty_root, 'Добавить первый слот') is not None, 'First-shift CTA missing'
        device.tap_node('Добавить первый слот')
        device.wait_node('Сохранить слот')
        device.tap_node('Отмена')
        device.tap_node('Главная')
        root_after_cancel = device.dump('first-slot-abandoned')
        assert device.find_node(root_after_cancel, 'Смена ещё не записана') is not None, 'Leaving an unsaved form changed empty state'

    if args.focus == 'content':
        device.tap_node('Период')
        device.tap_visible_node('Записи периода')
        root = capture('01-empty-history-360-dark')
        assert device.find_node(root, 'Пока нет записей') is not None
    else:
        device.tap_node('Прогноз')
        device.wait_node('Импортировать отчёт')
        capture('01-empty-forecast-360-dark')
    if args.phase == 'after' and args.focus == 'full':
        # Preserve the design-review screenshots even if a later form-entry
        # smoke check fails in the Android IME interaction.
        device.tap_node('Настройки')
        device.wait_node(SETTINGS_RATE_LABEL, 20)
        settings_review = capture('design-review-settings-main-360-dark')
        assert device.find_node(settings_review, 'Действует с даты') is not None
        assert device.find_node(settings_review, SETTINGS_RATE_LABEL) is not None
        device.tap_node('Остальные условия')
        details_review = capture('design-review-settings-more-360-dark')
        assert device.find_node(details_review, 'Цель темпа для выплаты') is not None
        device.tap_node('Главная')
        device.wait_home(20)
    device.tap_node('Главная')
    device.wait_home(20)
    if args.phase == 'after':
        # The first slot in an empty period must persist its default zero order
        # count through the native Android store and a process restart.
        device.add_slot(hours=12, orders=None, reward=4320)
        first_slot = capture('first-slot-zero-orders')
        first_slot_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in first_slot.iter('node')))
        assert '12 ч' in first_slot_text and re.search(r'\b0 заказов\b', first_slot_text), first_slot_text
        device.adb('shell', 'am', 'force-stop', device.PACKAGE)
        device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
        device.wait_home(30)
        after_restart = capture('first-slot-zero-orders-after-restart')
        after_restart_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in after_restart.iter('node')))
        assert '12 ч' in after_restart_text and re.search(r'\b0 заказов\b', after_restart_text), after_restart_text
        device.adb('shell', 'pm', 'clear', device.PACKAGE)
        device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
        device.wait_home(30)
        device.wait_node('Смена ещё не записана', 20)
    device.add_slot(hours=4, orders=8, reward=1200)
    device.add_slot(hours=5, orders=10, reward=2000)
    if args.phase == 'after' and args.focus == 'full':
        # Exercise the new constructor in the Android WebView itself. These
        # fixture facts verify UI behavior only, never forecast accuracy.
        fact = capture('rhythm-constructor-fact')
        fact_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in fact.iter('node')))
        assert '9 ч' in fact_text and '18 заказов' in fact_text, fact_text
        device.tap_visible_node('Конструктор')
        constructor = capture('rhythm-constructor-baseline')
        constructor_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in constructor.iter('node')))
        assert 'СИМУЛЯЦИЯ' in constructor_text and 'не изменяет фактические данные' in constructor_text, constructor_text
        assert '9 ч' in constructor_text and '18 заказов' in constructor_text, constructor_text
        assert device.find_node(constructor, 'Дополнительные часы') is not None, constructor_text
        assert device.find_node(constructor, 'Дополнительные заказы') is not None, constructor_text
        initial_fields = [edit_text_value(node) for node in constructor.iter('node')
                          if node.get('class') == 'android.widget.EditText']
        assert '0:00' in initial_fields and '0' in initial_fields, constructor_text
        assert 'Факт 9 ч + добавка 0 ч = 9 ч' in constructor_text, constructor_text
        assert 'Факт 18 + добавка 0 = 18 заказов' in constructor_text, constructor_text

        # Inputs begin below the fold on a phone. Physically scroll each row
        # above the fixed navigation before measuring its touch targets; a
        # hidden WebView child has zero bounds and is not a size regression.
        device.tap_visible_node('Увеличить добавочные часы на 30 минут')
        hour_controls = capture('rhythm-constructor-hour-control')
        for label in ('Уменьшить добавочные часы на 30 минут',
                      'Увеличить добавочные часы на 30 минут'):
            assert ensure_labelled_target(hour_controls, label), (
                f'Visible constructor hour action must have a named 48dp touch target: {label}')
        hour_fields = [node for node in hour_controls.iter('node')
                       if node.get('class') == 'android.widget.EditText']
        assert len(hour_fields) >= 1, 'Constructor hour field is missing'
        hour_bounds = node_bounds(hour_fields[0])
        assert len(hour_bounds) == 4 and hour_bounds[3] - hour_bounds[1] >= 144, (
            f'Visible constructor hour input must be at least 48dp tall: {hour_fields[0].get("text")} {hour_bounds}')
        assert edit_text_value(hour_fields[0]) == '0:30', hour_fields[0].attrib

        device.tap_visible_node('Увеличить добавочные заказы на 1')
        changed = capture('rhythm-constructor-virtual-values')
        changed_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in changed.iter('node')))
        for label in ('Уменьшить добавочные заказы на 1',
                      'Увеличить добавочные заказы на 1'):
            assert ensure_labelled_target(changed, label), (
                f'Visible constructor order action must have a named 48dp touch target: {label}')
        changed_fields = [node for node in changed.iter('node')
                          if node.get('class') == 'android.widget.EditText']
        assert len(changed_fields) >= 2, 'Constructor input fields are missing'
        order_bounds = node_bounds(changed_fields[1])
        assert len(order_bounds) == 4 and order_bounds[3] - order_bounds[1] >= 144, (
            f'Visible constructor order input must be at least 48dp tall: {changed_fields[1].get("text")} {order_bounds}')
        assert '9 ч 30 мин' in changed_text and '19 заказов' in changed_text, changed_text
        changed_values = [edit_text_value(node) for node in changed_fields]
        assert '0:30' in changed_values and '1' in changed_values, changed_text
        assert 'Факт 9 ч + добавка 30 мин = 9 ч 30 мин' in changed_text, changed_text
        assert 'Факт 18 + добавка 1 = 19 заказов' in changed_text, changed_text
        device.tap_visible_node('Факт', direction='up')
        fact_after = capture('rhythm-constructor-fact-unchanged')
        fact_after_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in fact_after.iter('node')))
        assert '9 ч' in fact_after_text and '18 заказов' in fact_after_text, fact_after_text
        device.tap_visible_node('Конструктор')
        restored_scenario = capture('rhythm-constructor-switch-restored')
        restored_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in restored_scenario.iter('node')))
        assert '9 ч 30 мин' in restored_text and '19 заказов' in restored_text, restored_text
        device.tap_visible_node('Сбросить добавки')
        reset = capture('rhythm-constructor-reset')
        reset_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in reset.iter('node')))
        assert '9 ч' in reset_text and '18 заказов' in reset_text, reset_text
        reset_fields = [edit_text_value(node) for node in reset.iter('node')
                        if node.get('class') == 'android.widget.EditText']
        assert '0:00' in reset_fields and '0' in reset_fields, reset_text
        # The financial summary now separates Reset from the future-slot controls.
        # Bring the controls into the viewport before measuring their hitboxes.
        device.tap_visible_node('Увеличить на 30 минут')
        slot_controls = capture('rhythm-constructor-slot-finances')
        for label in ('Уменьшить на 30 минут', 'Увеличить на 30 минут'):
            assert ensure_labelled_target(slot_controls, label), (
                f'Visible future-slot action must have a named 48dp touch target: {label}')
        assert ensure_labelled_target(slot_controls, 'Длительность будущего слота', role_name='SeekBar'), (
            'Visible future-slot slider must meet the named 48dp touch target')
        checks.append({'check': 'Home rhythm constructor on Android WebView', 'status': 'PASS',
                       'device': 'Android 35 WebView UI', 'synthetic': True,
                       'accuracyEvaluated': False,
                       'verified': ['fact baseline', 'simulation label', '30-minute and 1-order controls',
                                    '48dp future-slot stepper and slider targets',
                                    'Fact remains unchanged', 'scenario survives mode switch', 'reset']})
    if args.phase == 'after' and args.focus == 'full':
        # Exercise export modal. Cancel must never mutate the fixture.
        # Constructor inputs are below the fold. Return to the top before
        # tapping the Home toolbar export button; stale WebView coordinates
        # can otherwise hit the fixed bottom navigation.
        device.tap_visible_node('Экспорт для ChatGPT', direction='up')
        device.wait_node('Резервная копия JSON')
        opened = capture('export-dialog-360-dark')
        for action in ('Поделиться отчётом', 'Сохранить отчёт', 'Резервная копия JSON', 'Закрыть'):
            assert device.find_action_node(opened, action) is not None, f'Export action missing: {action}'
        device.tap_node('Закрыть')
        closed = device.dump('export-dialog-closed')
        assert device.find_node(closed, 'Сохранить отчёт') is None, 'Export modal remained open'
        assert device.find_node(closed, 'Главная') is not None, 'Export modal did not restore the home screen'
    if args.phase == 'after' and args.focus != 'content':
        device.tap_node('Прогноз')
        # Set a deterministic value from whatever the current plan uses. The
        # app can legitimately open with a previously saved duration, so a
        # fixed tap count would make this persistence check order-dependent.
        set_active_hours_with_controls(6.5, 'plan-set-before-process-restart')
        device.tap_node('Главная')
        device.adb('shell', 'am', 'force-stop', device.PACKAGE)
        device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
        device.wait_home(30)
        device.tap_node('Прогноз')
        root = capture('plan-6-5-after-process-restart')
        fields = [n.get('text', '') for n in root.iter('node') if n.get('class') == 'android.widget.EditText']
        assert len(fields) == 2 and [float(v.replace(',', '.')) for v in fields] == [6.5, 14], fields
        for _ in range(3):
            device.tap_node(f'Активные часы: плюс {FORECAST_STEP_MINUTES} минут')
        root = device.dump('duration-gesture-before')
        assert durations(root) == [8, 14], 'Restore before gesture checks failed'
        slider = next(n for n in root.iter('node') if n.get('class') == 'android.widget.SeekBar'
                      and 'Активные часы' in n.get('text', ''))
        b = list(map(int, re.findall(r'\d+', slider.get('bounds', ''))))
        y = (b[1] + b[3]) // 2
        device.adb('shell', 'input', 'tap', str(b[2]-8), str(y))
        root = capture('duration-track-touch')
        assert durations(root) == [8, 14], 'Track touch changed duration'
        thumb = b[0] + 51 + (b[2]-b[0]-102) // 3  # 34 dp thumb, value 8/24, density 3.
        device.adb('shell', 'input', 'swipe', str(thumb), str(y), str(thumb+120), str(y), '450')
        root = capture('duration-thumb-drag')
        assert durations(root) == [10, 14], 'Thumb drag must use four 30-minute detents'
        for _ in range(4):
            device.tap_node(f'Активные часы: минус {FORECAST_STEP_MINUTES} минут')
        device.tap_node('Главная')
    for width, size in [(360, '1080x2400'), (390, '1170x2532'), (393, '1179x2532'), (412, '1236x2532')]:
        device.adb('shell', 'wm', 'size', size)
        for mode in ['dark', 'light']:
            device.tap_node('Главная')
            theme(mode)
            suffix = f'{width}-{mode}'
            root = capture(f'home-{suffix}')
            if args.phase == 'after' and args.focus == 'full' and suffix != '360-dark':
                device.tap_node('Экспорт для ChatGPT')
                device.wait_node('Резервная копия JSON')
                opened = capture(f'export-dialog-{suffix}')
                for action in ('Поделиться отчётом', 'Сохранить отчёт',
                               'Резервная копия JSON', 'Закрыть'):
                    assert device.find_action_node(opened, action) is not None, f'Export action missing: {action}'
                device.tap_node('Закрыть')
            period_choice = device.find_action_node(root, 'Выбрать расчётный период')
            pb = list(map(int, re.findall(r'\d+', period_choice.get('bounds', '')))) if period_choice is not None else []
            assert len(pb) == 4 and pb[2] > pb[0] and pb[3]-pb[1] >= 144, (
                f'Home period button must be at least 48dp tall: {pb}, {suffix}'
            )
            assert any(device.find_node(root, name) is not None for name in ('Темп периода', 'ТЕМП ПЕРИОДА')), 'Period pace is missing'
            device.adb('shell', 'input', 'swipe', '540', '1800', '540', '750', '450')
            root = capture(f'home-finance-{suffix}')
            assert any(device.find_node(root, name) is not None for name in ('Общий доход', 'ОБЩИЙ ДОХОД')), 'Income is missing from the main scroll'
            if args.phase == 'after' and args.focus == 'full' and suffix == '360-dark':
                action = 'Настроить условия выплаты'
                for attempt in range(8):
                    if action_above_navigation(root, action):
                        break
                    webview = next((n for n in root.iter('node')
                                   if n.get('class') == 'android.webkit.WebView'), None)
                    navigation = device.find_node(root, 'Главная')
                    web_bounds = list(map(int, re.findall(r'\d+', webview.get('bounds', '')))) if webview is not None else []
                    nav_bounds = list(map(int, re.findall(r'\d+', navigation.get('bounds', '')))) if navigation is not None else []
                    assert len(web_bounds) == len(nav_bounds) == 4, 'Home scroll or navigation bounds missing'
                    bottom = min(web_bounds[3], nav_bounds[1])
                    x = (web_bounds[0] + web_bounds[2]) // 2
                    device.adb('shell', 'input', 'swipe', str(x),
                               str(web_bounds[1] + (bottom-web_bounds[1]) * 3 // 4),
                               str(x), str(web_bounds[1] + (bottom-web_bounds[1]) // 4), '350')
                    root = device.dump(f'home-payment-action-scroll-{attempt}')
                else:
                    raise AssertionError('Payment-settings action is not reachable above fixed navigation')
                capture('home-payment-action-visible')
                device.tap_node(action)
                device.wait_node(SETTINGS_RATE_LABEL, 20)
                settings_root = capture('payment-settings-action-opened')
                assert device.find_node(settings_root, 'Действует с даты') is not None, (
                    'Payment-settings action did not open the dated tariff settings'
                )
                device.tap_node('Главная')
                device.wait_home(20)
            if args.focus == 'content':
                visible_text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in root.iter('node')))
                if '3 240' not in visible_text:
                    missing_content.append(f'home-income-{suffix}: {visible_text}')
            if args.focus == 'content':
                continue
            device.tap_node('Период')
            capture('period-' + suffix)
            device.tap_visible_node('Записи периода')
            root = capture('history-' + suffix)
            # Android 35 is fixed at 480 dpi (3 px per dp). Edit affordances
            # must be at least 48 dp high, not merely readable text labels.
            for slot_num in (1, 2):
                label = f'Редактировать Слот {slot_num}'
                edit = device.find_node(root, label)
                assert edit is not None, f'Missing history edit action: {label}'
                eb = list(map(int, re.findall(r'\d+', edit.get('bounds', ''))))
                assert len(eb) == 4 and eb[3] - eb[1] >= 144, (
                    f'{label} tap height is below 48 dp at 480 dpi: {eb}'
                )
            text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in root.iter('node')))
            assert '9 ч' in text and '18 заказов' in text and '3 200' in text, text
            if args.phase == 'after' and args.focus == 'full':
                for attempt in range(8):
                    current = device.dump(f'closure-action-{suffix}-{attempt}')
                    action = device.find_node(current, 'Закрытие периода')
                    nav = device.find_node(current, 'Главная')
                    bounds = list(map(int, re.findall(r'\d+', action.get('bounds', '')))) if action is not None else []
                    nav_bounds = list(map(int, re.findall(r'\d+', nav.get('bounds', '')))) if nav is not None else []
                    if len(bounds) == 4 and len(nav_bounds) == 4 and 0 < bounds[1] < bounds[3] <= nav_bounds[1]:
                        break
                    device.adb('shell', 'input', 'swipe', '540', '1800', '540', '650', '350')
                else:
                    raise AssertionError('Closure action not visible after History scroll: ' + suffix)
                device.tap_node('Закрытие периода')
                device.wait_node('Сохранить закрытие', 20)
                capture('closure-' + suffix)
                device.tap_node('Назад')
                device.wait_node('История', 20)
            device.tap_node('Прогноз')
            device.wait_node('Импортировать отчёт')
            capture('forecast-' + suffix)
            device.tap_node('Настройки')
            root = capture(f'settings-main-{suffix}')
            assert device.find_node(root, 'Действует с даты') is not None
            assert device.find_node(root, SETTINGS_RATE_LABEL) is not None, 'Date and rate must share the same screen'
            if args.focus != 'delta':
                device.tap_node('Остальные условия')
                root = capture(f'settings-more-{suffix}')
                assert device.find_node(root, 'Цель темпа для выплаты') is not None
                # The DOM can list off-screen fields with [0,0][0,0] bounds.
                # For each payment setting, independently prove scroll reachability.
                fields = ('Цель темпа для выплаты', 'Темп для премии',
                          'Минимум часов за период', 'Критический темп',
                          'Премия за темп', 'Премия за 12 недель')
                for field_index, label in enumerate(fields):
                    visible = False
                    fb = []
                    for attempt in range(8):
                        root = device.dump(f'settings-field-{suffix}-{field_index}-{attempt}')
                        node = device.find_node(root, label)
                        nav = device.find_node(root, 'Главная')
                        nb = list(map(int, re.findall(r'\d+', nav.get('bounds', '')))) if nav is not None else []
                        fb = list(map(int, re.findall(r'\d+', node.get('bounds', '')))) if node is not None else []
                        if (len(nb) == len(fb) == 4 and fb[2] > fb[0] and
                            fb[3] > fb[1] and fb[1] >= 0 and fb[3] <= nb[1]):
                            visible = True
                            break
                        device.adb('shell', 'input', 'swipe', '540', '1770', '540', '680', '360')
                    assert visible, f'Payment setting not reachable by scroll: {label}; bounds={fb}'
                    capture(f'settings-field-visible-{suffix}-{field_index}')
                # Save is below the full payment form; verify a safe on-screen
                # hit target by scrolling before activating the unchanged fixture.
                device.tap_visible_node('Сохранить условия')
            if args.phase == 'after':
                verify_add_center(device.dump('add-center-' + suffix))
            device.tap_node('Добавить слот')
            root = capture('form-' + suffix)
            if args.phase == 'after' and args.focus == 'full' and suffix == '390-dark':
                verify_return_to_tax_field(suffix)
                device.tap_node('Отмена')
                device.tap_node('Добавить слот')
                root = capture('form-resumed-' + suffix)
            edit = next(n for n in root.iter('node') if n.get('class') == 'android.widget.EditText')
            b = list(map(int, re.findall(r'\d+', edit.get('bounds', ''))))
            device.adb('shell', 'input', 'tap', str((b[0]+b[2])//2), str((b[1]+b[3])//2))
            capture('keyboard-' + suffix)
            device.adb('shell', 'input', 'keyevent', '4')
            # RED in #40173464789: a second hardware Back leaves the form open.
            # Dismiss IME, then exercise the actual visible in-app Back handler.
            device.tap_node('Отмена')
            root = device.dump('form-abandoned-' + suffix)
            assert device.find_node(root, 'Главная') is not None, (
                'Canceling the form must restore history with bottom navigation'
            )
            assert device.find_node(root, 'История') is not None or device.find_node(root, 'ИСТОРИЯ') is not None, (
                'Canceled form did not return to history'
            )
    if args.focus == 'content':
        assert not missing_content, 'Main headings or values missing: ' + ', '.join(missing_content)
        return
    device.tap_node('Главная')
    for scale in ['1.3', '1.5', '2.0']:
        device.adb('shell', 'settings', 'put', 'system', 'font_scale', scale)
        device.adb('shell', 'am', 'force-stop', device.PACKAGE)
        device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
        device.wait_home(30)
        home_root = capture('font-' + scale + '-home')
        if scale == '2.0':
            # This fixture has 18 orders / 9 active hours against a 1.80 goal.
            # At 200% font the visible 111% must NOT sit under the bottom nav.
            percent = device.find_node(home_root, '111%')
            nav_home = device.find_node(home_root, 'Главная')
            assert percent is not None and nav_home is not None, '200% progress or bottom navigation missing'
            percent_box = list(map(int, re.findall(r'\d+', percent.get('bounds', ''))))
            nav_box = list(map(int, re.findall(r'\d+', nav_home.get('bounds', ''))))
            assert len(percent_box) == 4 and len(nav_box) == 4
            assert percent_box[1] >= 0 and percent_box[3] <= nav_box[1], (
                f'200% progress is covered by bottom navigation: {percent_box}, {nav_box}'
            )
        device.tap_node('Прогноз')
        root = capture('font-' + scale + '-forecast')
        before_scroll = durations(root)
        for attempt in range(8):
            root = device.dump(f'font-scroll-current-{attempt}')
            action = device.find_node(root, 'Импортировать отчёт')
            nav = device.find_node(root, 'Главная')
            if action is not None and nav is not None:
                ab = list(map(int, re.findall(r'\d+', action.get('bounds', ''))))
                nb = list(map(int, re.findall(r'\d+', nav.get('bounds', ''))))
                if len(ab) == 4 and ab[3] > ab[1] and ab[3] <= nb[1]:
                    break
            scroll = next((n for n in root.iter('node') if n.get('scrollable') == 'true' and n.get('class') != 'android.widget.HorizontalScrollView'), None)
            if scroll is None:
                scroll = next(n for n in root.iter('node') if n.get('class') == 'android.webkit.WebView')
            b = list(map(int, re.findall(r'\d+', scroll.get('bounds', ''))))
            x = (b[0]+b[2])//2
            device.adb('shell', 'input', 'swipe', str(x), str(b[1]+(b[3]-b[1])*3//4), str(x), str(b[1]+(b[3]-b[1])//4), '450')
        root = capture('font-' + scale + '-forecast-bottom')
        assert durations(root) == before_scroll, 'Vertical scroll changed planned hours'
        action = device.find_node(root, 'Импортировать отчёт')
        nav = device.find_node(root, 'Главная')
        assert action is not None and nav is not None, 'Large-text import action missing'
        action_bounds = list(map(int, re.findall(r'\d+', action.get('bounds', ''))))
        nav_bounds = list(map(int, re.findall(r'\d+', nav.get('bounds', ''))))
        assert action_bounds[2] > action_bounds[0] and action_bounds[3] > action_bounds[1] and action_bounds[1] >= 0 and action_bounds[3] <= nav_bounds[1], 'Large-text import is missing or covered by navigation'
        if scale == '2.0' and args.phase == 'after' and args.focus == 'full':
            # Controls are verified separately in their scroll positions;
            # demanding them and the bottom import action in one viewport is
            # impossible on an 800dp display at 200% text size.
            root = scroll_forecast_to_top()
            assert durations(root) == [8, 14], f'Unexpected 200% baseline: {durations(root)}'
            interactions = (
                (f'Полный слот: плюс {FORECAST_STEP_MINUTES} минут', 'font-2.0-slot-plus', [8, 14.5]),
                (f'Полный слот: минус {FORECAST_STEP_MINUTES} минут', 'font-2.0-slot-restored', [8, 14]),
                (f'Активные часы: плюс {FORECAST_STEP_MINUTES} минут', 'font-2.0-active-plus', [8.5, 14]),
                (f'Активные часы: минус {FORECAST_STEP_MINUTES} минут', 'font-2.0-both-restored', [8, 14]),
            )
            for label, screenshot_name, expected in interactions:
                scroll_forecast_action_into_view(label)
                device.tap_node(label)
                current = capture(screenshot_name)
                assert durations(current) == expected, (
                    f'200% action {label} produced {durations(current)}, expected {expected}'
                )
            scroll_forecast_action_into_view('Импортировать видео')
            root = capture('font-2.0-forecast-actions-restored')
            assert durations(root) == [8, 14], (
                f'200% action scroll changed planned hours: {durations(root)}'
            )
            action = device.find_node(root, 'Импортировать отчёт')
            nav = device.find_node(root, 'Главная')
            ab = list(map(int, re.findall(r'\d+', action.get('bounds', '')))) if action is not None else []
            nb = list(map(int, re.findall(r'\d+', nav.get('bounds', '')))) if nav is not None else []
            assert len(ab) == len(nb) == 4 and ab[1] >= 0 and ab[3] <= nb[1], (
                f'200% import action was not reachable after slider checks: {ab}, {nb}'
            )
            video_action = device.find_node(root, 'Импортировать видео')
            vb = list(map(int, re.findall(r'\d+', video_action.get('bounds', '')))) if video_action is not None else []
            webview = next((n for n in root.iter('node') if n.get('class') == 'android.webkit.WebView'), None)
            wb = list(map(int, re.findall(r'\d+', webview.get('bounds', '')))) if webview is not None else []
            assert len(vb) == len(wb) == 4 and vb[1] >= ab[3] and vb[3] <= nb[1], (
                f'200% import actions are not vertically stacked above navigation: {ab}, {vb}, {nb}'
            )
            assert abs(ab[0] - vb[0]) <= 24 and abs(ab[2] - vb[2]) <= 24 and ab[2] - ab[0] >= (wb[2] - wb[0]) * .75, (
                f'200% import actions did not use one readable column: {ab}, {vb}, {wb}'
            )
            device.adb('shell', 'am', 'force-stop', device.PACKAGE)
            device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
            device.wait_home(30)
            device.tap_node('Прогноз')
            reloaded = device.dump('font-2.0-both-after-process-death')
            assert durations(reloaded) == [8, 14], (
                f'200% round-trip values changed after process death: {durations(reloaded)}'
            )
        if scale == '1.3' and args.phase == 'after' and args.focus == 'full':
            # An Android file import starts DocumentsUI. Dismissing the picker
            # is a CANCEL operation, never an empty import or reset.
            device.tap_node('Импортировать отчёт')
            picker_seen = False
            for picker_attempt in range(15):
                try:
                    picker_root = device.dump(f'import-picker-current-{picker_attempt}')
                except (ET.ParseError, RuntimeError):
                    time.sleep(.5)
                    continue
                if any('documentsui' in n.get('package', '').lower()
                       for n in picker_root.iter('node')):
                    picker_seen = True
                    break
                time.sleep(.5)
            assert picker_seen, 'Native ACTION_OPEN_DOCUMENT picker did not appear'
            capture('forecast-import-native-picker-1.3')
            device.adb('shell', 'input', 'keyevent', '4')
            device.wait_node('Импортировать отчёт', 25)
            back_from_picker = capture('forecast-import-cancelled-1.3')
            assert durations(back_from_picker) == before_scroll, (
                'Canceling native import changed 14h slot or working hours'
            )
            assert device.find_node(back_from_picker, 'Главная') is not None, (
                'Canceling import did not restore forecast navigation'
            )
        device.tap_node('Настройки')
        capture('font-' + scale + '-settings')
        device.tap_node('Добавить слот')
        capture('font-' + scale + '-form')
        device.adb('shell', 'input', 'keyevent', '4')
        device.tap_node('Главная')
    if args.phase == 'after' and args.focus == 'full':
        verify_offline_forecast_calculation()
    logs = device.adb('logcat', '-d', '-t', '4000')
    (out / 'logcat.txt').write_text(logs)
    assert not re.search(r'FATAL EXCEPTION:[\s\S]{0,300}ru\.courier\.finance', logs)
    if args.phase == 'after' and missing_content:
        raise AssertionError('Main content is missing from the native accessibility tree: ' + ', '.join(missing_content))


status = 'PASS'
try:
    main()
except Exception as error:
    status = 'FAIL'
    checks.append({'status': 'FAIL', 'error': str(error)})
    try:
        capture('failure')
    except Exception:
        pass
    raise
finally:
    try:
        (out / 'logcat.txt').write_text(device.adb('logcat', '-d', '-t', '4000', check=False))
    except Exception:
        pass
    (out / 'ui-matrix.json').write_text(json.dumps({
        'result': status, 'phase': args.phase,
        'apkSha256': hashlib.sha256(args.apk.read_bytes()).hexdigest(),
        'testSigningOnly': args.phase == 'after', 'releaseUpgradeVerified': False,
        'visualAuditStatus': 'NOT_VERIFIED', 'imeInteractionStatus': 'CAPTURED_REQUIRES_REVIEW',
        'checks': checks, 'focus': args.focus,
        'limits': ['TalkBack not tested', 'Screenshot review required', 'Large-text scenarios run at the last configured width and theme, not the full width/theme matrix']
    }, ensure_ascii=False, indent=2))
