#!/usr/bin/env python3
"""Independent real Android35 UiAutomator XML matrix, NOT TalkBack speech QA.

Seven native surfaces and both file dialogs × two widths × two themes. Editable fields
are NOT required to have content-desc: Android recommends hint/labelFor and
warns that editable contentDescription can interfere with text navigation.
"""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

SURFACES = ('home', 'forecast', 'history', 'form', 'period',
            'settings-main', 'settings-more')
WIDTHS_DP = (360, 390)
THEMES = ('dark', 'light')
SCREENS = tuple(f'{s}-{w}-{t}' for s in SURFACES + ('export-dialog', 'import-dialog')
                for w in WIDTHS_DP for t in THEMES)
NAV = ('Главная', 'Период', 'Добавить слот', 'Прогноз', 'Настройки')
MIN_PX = 144  # Android emulator 480dpi, 3px/dp: 48dp = 144px


def bounds(node):
    return [int(x) for x in re.findall(r'-?\d+', node.get('bounds', ''))]


def visible(node):
    b = bounds(node)
    return len(b) == 4 and b[2] > b[0] and b[3] > b[1]


def name(node):
    return (node.get('content-desc') or node.get('text') or '').strip()


def role(node):
    return node.get('class', '').rsplit('.', 1)[-1]


def edit_text_value(node):
    """Return editable text without Android's localized hint appended to numbers.

    Some WebView number inputs are exposed by UiAutomator as e.g.
    ``"0, Дополнительные заказы"``. The first token is the input value; the
    comma and following words are spoken accessibility context, not user data.
    Preserve decimal commas when they are part of the number itself.
    """
    value = (node.get('text') or '').strip()
    match = re.match(r'^(.+?),\s+\D.*$', value)
    return match.group(1).strip() if match else value


def inspect(root, screen):
    result = {'named': 0, 'unnamed': 0, 'editTextsNotSpeechVerified': 0}
    for node in root.iter('node'):
        if node.get('clickable') != 'true' or not visible(node):
            continue
        if role(node) == 'EditText':
            result['editTextsNotSpeechVerified'] += 1
        elif name(node):
            result['named'] += 1
        else:
            result['unnamed'] += 1
            raise AssertionError(f'{screen}: unnamed clickable {role(node)} at {bounds(node)}')
    return result


def ensure_labelled_target(root, label, *, role_name='Button', min_px=MIN_PX):
    for node in root.iter('node'):
        if (node.get('clickable') != 'true' or role(node) != role_name
                or not name(node) or label not in name(node) or not visible(node)):
            continue
        b = bounds(node)
        if b[2]-b[0] >= min_px and b[3]-b[1] >= min_px:
            return True
    return False


def action_above_navigation(root, label, *, min_px=MIN_PX, navigation_label='Главная'):
    """Check a scrolled action target is fully tappable above fixed navigation."""
    navigation = next((node for node in root.iter('node')
                       if role(node) == 'Button' and node.get('clickable') == 'true'
                       and name(node) == navigation_label and visible(node)), None)
    if navigation is None:
        return False
    nav_bounds = bounds(navigation)
    for node in root.iter('node'):
        if (role(node) != 'Button' or node.get('clickable') != 'true'
                or name(node) != label or not visible(node)):
            continue
        action_bounds = bounds(node)
        if (action_bounds[2] - action_bounds[0] >= min_px
                and action_bounds[3] - action_bounds[1] >= min_px
                and action_bounds[3] <= nav_bounds[1]):
            return True
    return False


def visible_period_day_card(root):
    """Require a real daily-ledger row in the initial viewport, not below-fold links."""
    for node in root.iter('node'):
        label = name(node)
        if (re.search(r'\b\d+\s+слот(?:а|ов)?\b', label)
                and '₽' in label and visible(node)):
            b = bounds(node)
            if b[3] - b[1] >= MIN_PX:
                return True
    return False


def inspect_all_layouts(directory):
    results = {}
    checked_controls = 0
    for screen in SCREENS:
        file = directory / (screen + '.xml')
        assert file.exists(), f'missing native XML: {file}'
        root = ET.parse(file).getroot()
        results[screen] = inspect(root, screen)
        required = []
        if screen.startswith('export-dialog-'):
            required.extend((s, 'Button') for s in (
                'Поделиться отчётом', 'Сохранить отчёт',
                'Резервная копия JSON', 'Закрыть'))
        elif screen.startswith('import-dialog-'):
            required.extend((s, 'Button') for s in ('Импортировать', 'Отмена'))
        else:
            surface = screen.rsplit('-', 2)[0]
            theme = screen.rsplit('-', 1)[-1]
            if surface == 'form':
                required.append(('Отмена', 'Button'))
            elif surface != 'home':
                required.append(('Назад', 'Button'))
            required.append(('Включить дневную тему' if theme == 'dark'
                             else 'Включить ночную тему', 'Button'))
            if surface != 'form':
                required.extend((s, 'Button') for s in NAV)
            if surface == 'home':
                required.extend((s, 'Button') for s in (
                    'Экспорт для ChatGPT', 'Выбрать расчётный период'))
                # The below-fold payment action is checked after scrolling in
                # qa/ui_audit_matrix.py, where it is also activated.
            if surface == 'forecast':
                required.extend((s, 'SeekBar') for s in ('Полный слот', 'Активные часы'))
                required.extend((s, 'Button') for s in (
                    'Полный слот: минус', 'Полный слот: плюс',
                    'Активные часы: минус', 'Активные часы: плюс'))
                # Import action is below the fold on the unscrolled native screen.
                # Its reachability is tested by qa/xlsx_import_smoke.py with swipes.
            if surface == 'history':
                required.extend((s, 'Button') for s in (
                    'Редактировать Слот 1', 'Редактировать Слот 2'))
            if surface == 'form':
                required.append(('Сохранить слот', 'Button'))
                required.append(('', 'Spinner'))  # current dated spinner, named by value
            if surface == 'period':
                # The approved Period screen puts the editable daily ledger
                # directly below the date selector. History/export links are
                # below the long ledger/cycle content; reachability is checked
                # by the native UI matrix after scrolling.
                assert visible_period_day_card(root), (
                    f'{screen}: no visible daily-ledger entry in the initial viewport')
            # Settings Save is below the first viewport; qa/ui_audit_matrix.py
            # scrolls to and taps it on the real device.
            if surface in ('settings-main', 'settings-more'):
                required.append(('Остальные условия', 'View'))
        for label, kind in required:
            assert ensure_labelled_target(root, label, role_name=kind), (
                f'{screen}: missing >=48dp named {kind}: {label!r}')
            checked_controls += 1
    return {
        'result': 'PASS', 'test': 'native Android35 XML action layout matrix',
        'actualTalkBackSpeechTested': False, 'dpi': 480,
        'widthsDp': list(WIDTHS_DP), 'themes': list(THEMES),
        'screenCount': len(results), 'checkedNamed48dpTargets': checked_controls,
        'allActionNamesPresent': True,
        'editTextOccurrencesNotSpeechVerified': sum(
            r['editTextsNotSpeechVerified'] for r in results.values()),
        'screens': results,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--dir', type=Path, default=Path('qa-results/ui-after'))
    p.add_argument('--out', type=Path, default=Path('qa-results/ui-a11y/layout-29-result.json'))
    args = p.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    try:
        value = inspect_all_layouts(args.dir)
    except Exception as error:
        args.out.write_text(json.dumps({
            'result': 'FAIL', 'error': str(error),
            'actualTalkBackSpeechTested': False,
        }, ensure_ascii=False, indent=2))
        raise
    args.out.write_text(json.dumps(value, ensure_ascii=False, indent=2))
    print(f"PASS: {value['screenCount']} Android layouts, "
          f"{value['checkedNamed48dpTargets']} 48dp controls; TalkBack NOT RUN",
          flush=True)


if __name__ == '__main__':
    main()
