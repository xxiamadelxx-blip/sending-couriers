import tempfile
import unittest
from pathlib import Path
import xml.etree.ElementTree as ET
from qa.a11y_layout_matrix import (
    SCREENS, inspect, ensure_labelled_target, visible_period_day_card,
    action_above_navigation,
    inspect_all_layouts,
)


def nodes(*items):
    return ET.fromstring('<hierarchy>' + ''.join(items) + '</hierarchy>')


class NativeLayoutMatrixTests(unittest.TestCase):
    def test_nine_surfaces_four_layouts(self):
        expected = {f'{s}-{w}-{t}' for s in (
            'home', 'forecast', 'history', 'form', 'period',
            'settings-main', 'settings-more', 'export-dialog', 'import-dialog')
            for w in (360, 390) for t in ('dark', 'light')}
        self.assertEqual(set(SCREENS), expected)
        self.assertEqual(len(SCREENS), 36)

    def test_sufficient_48dp_target(self):
        root = nodes('<node class="android.widget.Button" clickable="true" '
                     'text="Главная" bounds="[0,0][144,144]"/>')
        self.assertTrue(ensure_labelled_target(root, 'Главная'))
        self.assertFalse(ensure_labelled_target(root, 'Главная', min_px=145))

    def test_constructor_steppers_below_48dp_do_not_pass_target_check(self):
        root = nodes('<node class="android.widget.Button" clickable="true" '
                     'text="Увеличить добавочные часы на 30 минут" bounds="[0,0][108,123]"/>')
        self.assertFalse(ensure_labelled_target(root, 'Увеличить добавочные часы'))

    def test_future_slot_slider_below_48dp_does_not_pass_target_check(self):
        root = nodes('<node class="android.widget.SeekBar" clickable="true" '
                     'text="4 ч, Длительность будущего слота" bounds="[0,0][144,135]"/>')
        self.assertFalse(ensure_labelled_target(
            root, 'Длительность будущего слота', role_name='SeekBar'))

    def test_payment_settings_action_must_be_above_navigation_after_scroll(self):
        visible = nodes('<node class="android.widget.Button" clickable="true" '
                        'text="Настроить условия выплаты" bounds="[48,1800][500,1944]"/>'
                        '<node class="android.widget.Button" clickable="true" '
                        'text="Главная" bounds="[30,2000][249,2160]"/>')
        covered = nodes('<node class="android.widget.Button" clickable="true" '
                        'text="Настроить условия выплаты" bounds="[48,1950][500,2070]"/>'
                        '<node class="android.widget.Button" clickable="true" '
                        'text="Главная" bounds="[30,2000][249,2160]"/>')
        too_small = nodes('<node class="android.widget.Button" clickable="true" '
                          'text="Настроить условия выплаты" bounds="[48,1800][500,1943]"/>'
                          '<node class="android.widget.Button" clickable="true" '
                          'text="Главная" bounds="[30,2000][249,2160]"/>')
        self.assertTrue(action_above_navigation(visible, 'Настроить условия выплаты'))
        self.assertFalse(action_above_navigation(covered, 'Настроить условия выплаты'))
        self.assertFalse(action_above_navigation(too_small, 'Настроить условия выплаты'))

    def test_offscreen_inverted_bounds_never_count_as_accessible(self):
        root = nodes('<node class="android.widget.Button" clickable="true" '
                     'text="Записи периода" bounds="[48,2427][1122,2388]"/>')
        self.assertFalse(ensure_labelled_target(root, 'Записи периода'))

    def test_period_requires_visible_day_card_instead_of_below_fold_links(self):
        visible_card = nodes('<node class="android.view.View" text="3 ноября 2026 2 слота '
                             '3 200 ₽ Выплачено 9 ч · 18 заказов" bounds="[39,728][1041,983]"/>')
        offscreen_card = nodes('<node class="android.view.View" text="3 ноября 2026 2 слота '
                              '3 200 ₽ Выплачено 9 ч · 18 заказов" bounds="[39,2201][1041,2100]"/>')
        self.assertTrue(visible_period_day_card(visible_card))
        self.assertFalse(visible_period_day_card(offscreen_card))

    def test_empty_clickable_action_fails(self):
        root = nodes('<node class="android.widget.Button" clickable="true" '
                     'text="" content-desc="" bounds="[0,0][144,144]"/>')
        with self.assertRaisesRegex(AssertionError, 'unnamed clickable'):
            inspect(root, 'home-360-dark')

    def test_missing_snapshot_must_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(AssertionError, 'missing native XML'):
                inspect_all_layouts(Path(tmp))

    def test_edit_text_value_is_not_a_spoken_label_proof(self):
        root = nodes('<node class="android.widget.EditText" clickable="true" '
                     'text="360" content-desc="" bounds="[0,0][300,144]"/>')
        result = inspect(root, 'settings-main-390-dark')
        self.assertEqual(result['unnamed'], 0)
        self.assertEqual(result['named'], 0)
        self.assertEqual(result['editTextsNotSpeechVerified'], 1)


if __name__ == '__main__':
    unittest.main()
