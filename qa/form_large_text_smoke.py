#!/usr/bin/env python3
"""Android35 black-box UI-M2: 200% form fields, keyboard, save, restart.

This executes only in a disposable QA emulator preseeded with synthetic
4h/8 and 5h/10 slots by ui_audit_matrix.py. No personal files or credentials.
"""
from collections import Counter
import json
import re
import time
import xml.etree.ElementTree as ET
import emulator_smoke as device
import xlsx_import_smoke as backup

OUT = device.ROOT / 'qa-results' / 'ui-form-200'
OUT.mkdir(parents=True, exist_ok=True)
device.OUT = OUT
LABELS = ('Часы за слот', 'Заказы за слот', 'Выплачено',
          'Налог', 'Комиссия парка', 'Чаевые', 'Отдельные бонусы')
VALUES = {'Часы за слот': '1', 'Заказы за слот': '2', 'Выплачено': '300'}

def bounds(node):
    return list(map(int, re.findall(r'\d+', node.get('bounds', '')))) if node is not None else []

def snap(name):
    root = device.dump(name)
    device.screenshot(name)
    return root

def input_after_label(root, label):
    nodes = list(root.iter('node'))
    for index, node in enumerate(nodes):
        if (node.get('text') or node.get('content-desc') or '') != label:
            continue
        for other in nodes[index + 1:]:
            if other.get('class') == 'android.widget.EditText':
                return other
            if (other.get('text') or other.get('content-desc') or '') in LABELS:
                break
    return None

def form_scroll(root):
    return next((n for n in root.iter('node') if n.get('scrollable') == 'true'
                 and n.get('class') == 'android.view.View'), None)

def input_visible(root, label):
    scroll = form_scroll(root)
    label_node = device.find_node(root, label)
    field = input_after_label(root, label)
    sb, lb, eb = bounds(scroll), bounds(label_node), bounds(field)
    if len(sb) != 4 or len(lb) != 4 or len(eb) != 4:
        return None
    pb = bounds(device.find_node(root, 'Сохранить слот'))
    if len(pb) != 4 or pb[2] <= pb[0]:
        return None
    upper, lower = sb[1], min(sb[3], pb[1])
    visible = min(eb[3], lower) - max(eb[1], upper)
    label_visible = min(lb[3], lower) - max(lb[1], upper)
    if eb[2] <= eb[0] or visible < 144 or label_visible < 18 or lb[2] <= lb[0]:
        return None
    return ((eb[0] + eb[2]) // 2, max(eb[1], upper) + visible // 2)

def swipe_form(root):
    sb = bounds(form_scroll(root))
    assert len(sb) == 4 and sb[3] - sb[1] > 350, f'Form not scrollable at 200%: {sb}'
    x = (sb[0] + sb[2]) // 2
    start = sb[1] + (sb[3] - sb[1]) * 3 // 4
    end = sb[1] + (sb[3] - sb[1]) // 4
    device.adb('shell', 'input', 'swipe', str(x), str(start), str(x), str(end), '300')

def scroll_until_input(label, stage):
    last = None
    for attempt in range(11):
        root = device.dump(f'{stage}-{attempt}')
        point = input_visible(root, label)
        if point is not None:
            return point
        last = bounds(device.find_node(root, label))
        swipe_form(root)
    raise AssertionError(f'200% form input unreachable by scroll: {label}; bounds={last}')

def focused_field_completely_visible(root, label):
    """Native IME focus must not push a field label behind the fixed heading."""
    scroll = form_scroll(root)
    node = device.find_node(root, label)
    field = input_after_label(root, label)
    save = device.find_node(root, 'Сохранить слот')
    sb, lb, eb, pb = map(bounds, (scroll, node, field, save))
    if any(len(b) != 4 for b in (sb, lb, eb, pb)):
        return False
    lower = min(sb[3], pb[1])
    return (lb[2] > lb[0] and eb[2] > eb[0]
            and sb[1] <= lb[1] < lb[3] <= lower
            and sb[1] <= eb[1] < eb[3] <= lower)

def wait_for_keyboard_layout(label, mode, timeout=3.0):
    """Wait for keyboard geometry and WebView focus scrolling to settle."""
    deadline = time.monotonic() + timeout
    previous = None
    stable_samples = 0
    keyboard_open_at = None
    stable_since = None
    root = None
    attempt = 0
    while time.monotonic() < deadline:
        root = device.dump(f'200-{mode}-{label}-ime-settle-{attempt}')
        attempt += 1
        webview = next((n for n in root.iter('node')
                        if n.get('class') == 'android.webkit.WebView'), None)
        web_bounds = bounds(webview)
        save_bounds = bounds(device.find_node(root, 'Сохранить слот'))
        signature = (web_bounds, bounds(form_scroll(root)),
                     bounds(device.find_node(root, label)),
                     bounds(input_after_label(root, label)), save_bounds)
        keyboard_open = (len(web_bounds) == 4 and len(save_bounds) == 4
                         and 0 < save_bounds[1] < save_bounds[3] <= web_bounds[3]
                         and web_bounds[3] < 2100)
        now = time.monotonic()
        if keyboard_open:
            keyboard_open_at = keyboard_open_at or now
        else:
            keyboard_open_at = None
        if keyboard_open and signature == previous:
            stable_samples += 1
            if (stable_since is not None and stable_samples >= 1
                    and now - keyboard_open_at >= .65 and now - stable_since >= .5):
                return root
        else:
            stable_samples = 0
            stable_since = now if keyboard_open else None
        previous = signature
        time.sleep(.12)
    return root


def enter_and_check(label, value, point, mode):
    device.adb('shell', 'input', 'tap', str(point[0]), str(point[1]))
    root = wait_for_keyboard_layout(label, mode)
    webview = next((n for n in root.iter('node') if n.get('class') == 'android.webkit.WebView'), None)
    wb, pb = bounds(webview), bounds(device.find_node(root, 'Сохранить слот'))
    assert len(wb) == len(pb) == 4, f'IME/save elements absent for {label}'
    assert 0 < pb[1] < pb[3] <= wb[3] and pb[3]-pb[1] >= 144, (
        f'IME obscures 48dp save action: field={label}, save={pb}, webview={wb}')
    assert wb[3] < 2100, f'IME not opened: {label}, WebView={wb}'
    assert focused_field_completely_visible(root, label), (
        f'200% Android keyboard clips focused field label: {label}; '
        f'label={bounds(device.find_node(root, label))}; '
        f'scroll={bounds(form_scroll(root))}'
    )
    snap(f'200-{mode}-{label}-IME-label-fully-visible')
    if label == 'Выплачено':
        snap('200-390-light-IME-save-visible')
    device.adb('shell', 'input', 'text', value)
    edited = device.dump(f'200-{mode}-{label}-typed')
    assert any(n.get('class') == 'android.widget.EditText' and n.get('text') == value
               for n in edited.iter('node')), f'Input {value} not entered: {label}'
    device.adb('shell', 'input', 'keyevent', '4')

def period_history_center(root):
    action = bounds(device.find_node(root, 'Записи периода'))
    nav = bounds(device.find_node(root, 'Главная'))
    web = bounds(next((n for n in root.iter('node')
                      if n.get('class') == 'android.webkit.WebView'), None))
    if len(action) != 4 or len(nav) != 4 or len(web) != 4:
        return None
    # RED XML: [48,2427][1122,2388] is clipped/reversed offscreen.
    # Its midpoint is Android's OS Home navigation area, not an app button.
    if (action[2] <= action[0] or action[3]-action[1] < 144
            or action[1] < web[1] or action[3] > min(web[3], nav[1])):
        return None
    return ((action[0]+action[2])//2, (action[1]+action[3])//2)


def open_visible_period_history():
    for attempt in range(10):
        root = device.dump(f'200-period-history-scroll-{attempt}')
        point = period_history_center(root)
        if point is not None:
            snap('200-period-history-visible')
            device.adb('shell', 'input', 'tap', str(point[0]), str(point[1]))
            device.wait_node('История', 25)
            return
        web = next((n for n in root.iter('node')
                    if n.get('class') == 'android.webkit.WebView'), None)
        wb, nav = bounds(web), bounds(device.find_node(root, 'Главная'))
        assert len(wb) == len(nav) == 4, 'Period view/navigation missing at 200%'
        bottom = min(wb[3], nav[1])
        x = (wb[0]+wb[2])//2
        device.adb('shell', 'input', 'swipe',
                   str(x), str(wb[1]+(bottom-wb[1])*3//4),
                   str(x), str(wb[1]+(bottom-wb[1])//4), '340')
    raise AssertionError('Period history action unreachable by scroll at 200%')


def saved_entry_visible(root):
    """Find the new slot's facts in one day card, independent of midnight."""
    parents = {child: parent for parent in root.iter() for child in parent}
    date_pattern = re.compile(r'\d{1,2}\s+\S+\s+\d{4}')
    for node in root.iter('node'):
        if not date_pattern.fullmatch(node.get('text', '').strip()):
            continue
        card = parents.get(node)
        if card is None:
            continue
        texts = [' '.join(n.get('text', '').split()) for n in card.iter('node')]
        if ('1 ч' in texts and 'Отработано' in texts and '2' in texts
                and 'Заказов' in texts and 'Выплачено' in texts
                and '300 ₽' in texts):
            return True
    return False


def assert_synthetic_slots_persisted(state):
    """Verify the seed slots and the new slot from the app's JSON backup."""
    entries = state.get('entries')
    assert isinstance(entries, list), 'JSON backup has no entries list'
    assert len(entries) == 3 and all(isinstance(entry, dict) for entry in entries), (
        f'Expected exactly three saved slot records, got {entries!r}')
    actual = Counter((entry.get('dailyHours'), entry.get('dailyOrders'), entry.get('reward'))
                     for entry in entries)
    expected = Counter({(1, 2, 300): 1, (4, 8, 1200): 1, (5, 10, 2000): 1})
    assert actual == expected, (
        f'Saved slots changed or duplicated: expected {expected}, got {actual}')
    return {'entryCount': len(entries), 'facts': sorted(actual.elements(), key=repr)}


def assert_saved():
    device.wait_home(45)
    device.tap_node('Период')
    open_visible_period_history()
    root = snap('200-390-light-history-saved')
    text = re.sub(r'\s+', ' ', ' '.join(n.get('text', '') for n in root.iter('node')))
    assert saved_entry_visible(root), (
        f'1h/2 orders/300 ₽ not visible in one saved day card: {text[:1400]}')
    return text

def prepare_large_text_fixture():
    """Create this gate's own state after upstream gates clear their app data."""
    device.adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
    device.adb('shell', 'wm', 'size', '1080x2400')
    device.adb('shell', 'wm', 'density', '480')
    device.adb('shell', 'am', 'force-stop', device.PACKAGE)
    device.adb('shell', 'pm', 'clear', device.PACKAGE)
    device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
    device.wait_home(45)
    device.add_slot(hours=4, orders=8, reward=1200)
    device.add_slot(hours=5, orders=10, reward=2000)

def main():
    prepare_large_text_fixture()
    for mode, size in [('360-dark', '1080x2400'), ('390-light', '1170x2532')]:
        device.adb('shell', 'wm', 'size', size)
        device.adb('shell', 'wm', 'density', '480')
        device.adb('shell', 'settings', 'put', 'system', 'font_scale', '2.0')
        device.adb('shell', 'am', 'force-stop', device.PACKAGE)
        device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
        device.wait_home(45)
        screen = device.dump(f'200-{mode}-theme')
        required_toggle = ('Включить ночную тему' if mode.endswith('light')
                           else 'Включить дневную тему')
        if device.find_node(screen, required_toggle) is None:
            device.tap_node('Включить дневную тему' if mode.endswith('light')
                            else 'Включить ночную тему')
        device.tap_node('Добавить слот')
        device.wait_node('Сохранить слот')
        snap(f'200-{mode}-form-first')
        for label in LABELS:
            point = scroll_until_input(label, f'200-{mode}-{label}')
            if label in ('Выплачено', 'Отдельные бонусы'):
                snap(f'200-{mode}-{label}-reachable')
            if mode == '390-light' and label in VALUES:
                enter_and_check(label, VALUES[label], point, mode)
        for attempt in range(12):
            root = device.dump(f'200-{mode}-work-{attempt}')
            bb = bounds(device.find_node(root, 'Рабочее время дня'))
            sb = bounds(form_scroll(root))
            pb = bounds(device.find_node(root, 'Сохранить слот'))
            if len(bb) == len(sb) == len(pb) == 4 and bb[2] > bb[0] and (
                sb[1] <= bb[1] < bb[3] <= min(sb[3], pb[1])):
                break
            swipe_form(root)
        else:
            raise AssertionError(f'200% working-time disclosure unreachable: {mode}')
        device.tap_node('Рабочее время дня')
        device.wait_node('Фактически работал')
        snap(f'200-{mode}-working-expanded')
        device.tap_node('Рабочее время дня')
        if mode == '360-dark':
            device.tap_node('Отмена')
            device.tap_node('Главная')
        else:
            device.tap_node('Сохранить слот')
            assert_saved()
            device.adb('shell', 'am', 'force-stop', device.PACKAGE)
            device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
            assert_saved()
            snap('200-390-light-history-after-restart')
            # Read the app's actual JSON backup at normal text scale. Records
            # may span two calendar days if CI crosses local midnight.
            device.adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
            device.adb('shell', 'am', 'force-stop', device.PACKAGE)
            device.adb('shell', 'am', 'start', '-n', device.ACTIVITY)
            device.wait_home(45)
            persisted = assert_synthetic_slots_persisted(backup.exported_state())
    (OUT / 'form-200-result.json').write_text(json.dumps({
        'result':'PASS', 'font_scale':2.0, 'synthetic':True,
        'width_theme':['360-dark', '390-light'], 'fields':list(LABELS),
        'saved':{'hours':1,'orders':2,'reward_rub':300},
        'after_restart':persisted
    },ensure_ascii=False,indent=2))
    print('PASS: 200% forms scroll, IME/save and post-restart synthetic history',flush=True)

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        try:
            snap('200-form-failure')
        except Exception:
            pass
        (OUT / 'form-200-result.json').write_text(json.dumps({
            'result':'FAIL','error':str(error)
        },ensure_ascii=False,indent=2))
        raise
