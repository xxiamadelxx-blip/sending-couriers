"""Independent UI-geometry unit fixtures for native large-text form."""
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'qa'))
import form_large_text_smoke as audit

def fake(label='Часы за слот', input_bounds='[48,1869][1122,2112]',
         label_bounds='[48,1746][1122,1851]', save_bounds='[48,2133][1122,2340]'):
    return ET.fromstring(f'''<hierarchy>
      <node class="android.view.View" scrollable="true" bounds="[42,861][1128,2097]">
        <node text="{label}" bounds="{label_bounds}" />
        <node class="android.widget.EditText" bounds="{input_bounds}" />
        <node text="Заказы за слот" bounds="[0,0][0,0]" />
        <node class="android.widget.EditText" bounds="[0,0][0,0]" />
      </node>
      <node text="Сохранить слот" bounds="{save_bounds}" />
    </hierarchy>''')

class FormLargeGeometry(unittest.TestCase):
    def test_48dp_input_and_label_inside_scroll_above_save(self):
        point = audit.input_visible(fake(), 'Часы за слот')
        self.assertIsNotNone(point)
        self.assertGreaterEqual(point[1], 1869)
        self.assertLessEqual(point[1], 2097)

    def test_offscreen_zero_bounds_are_not_a_pass(self):
        self.assertIsNone(audit.input_visible(fake(input_bounds='[0,0][0,0]'), 'Часы за слот'))

    def test_input_obscured_by_sticky_save_is_not_a_pass(self):
        self.assertIsNone(audit.input_visible(fake(input_bounds='[48,2120][1122,2360]'),'Часы за слот'))

    def test_less_than_48dp_exposed_is_not_a_pass(self):
        self.assertIsNone(audit.input_visible(fake(input_bounds='[48,2010][1122,2300]'),'Часы за слот'))

    def test_next_fields_input_cannot_validate_previous_label(self):
        self.assertIsNone(audit.input_visible(fake(input_bounds='[0,0][0,0]'),'Часы за слот'))

class PeriodHistoryAccessGeometry(unittest.TestCase):
    def fake_period(self, button):
        return ET.fromstring(f'''<hierarchy>
          <node class="android.webkit.WebView" bounds="[0,135][1170,2388]" />
          <node text="Записи периода" class="android.widget.Button" bounds="{button}" />
          <node text="Главная" class="android.widget.Button" bounds="[30,2202][249,2367]" />
        </hierarchy>''')

    def test_red_offscreen_bounds_cannot_tap_android_home(self):
        self.assertIsNone(audit.period_history_center(self.fake_period('[48,2427][1122,2388]')))

    def test_visible_period_action_returns_safe_tap(self):
        self.assertEqual(audit.period_history_center(self.fake_period('[48,1910][1122,2080]')),(585,1995))

    def test_action_covered_by_nav_is_rejected(self):
        self.assertIsNone(audit.period_history_center(self.fake_period('[48,2120][1122,2300]')))


class FocusedFieldLabelGeometry(unittest.TestCase):
    def focused(self, label, input_bounds='[48,927][1122,1185]'):
        return ET.fromstring(f'''<hierarchy>
          <node class="android.view.View" scrollable="true" bounds="[42,861][1128,1251]">
            <node text="Выплачено" bounds="{label}" />
            <node class="android.widget.EditText" bounds="{input_bounds}" />
          </node>
          <node text="Сохранить слот" bounds="[48,1287][1122,1494]" />
        </hierarchy>''')

    def test_red_ime_clips_reward_label_in_recorded_xml(self):
        self.assertFalse(audit.focused_field_completely_visible(
            self.focused('[48,804][1122,909]'), 'Выплачено'))

    def test_full_label_and_input_visible_inside_scroll(self):
        self.assertTrue(audit.focused_field_completely_visible(
            self.focused('[48,864][1122,969]', '[48,987][1122,1245]'),
            'Выплачено'))

    def test_partly_covered_input_is_not_a_pass(self):
        self.assertFalse(audit.focused_field_completely_visible(
            self.focused('[48,864][1122,969]', '[48,987][1122,1258]'),
            'Выплачено'))


class HistoryPersistence(unittest.TestCase):
    def test_large_text_gate_resets_and_seeds_its_own_synthetic_records(self):
        with patch.object(audit.device, 'adb') as adb, \
             patch.object(audit.device, 'wait_home') as wait_home, \
             patch.object(audit.device, 'add_slot') as add_slot:
            audit.prepare_large_text_fixture()

        calls = adb.call_args_list
        clear = calls.index(call('shell', 'pm', 'clear', audit.device.PACKAGE))
        launch = calls.index(call('shell', 'am', 'start', '-n', audit.device.ACTIVITY))
        self.assertLess(clear, launch)
        wait_home.assert_called_once_with(45)
        self.assertEqual(add_slot.call_args_list, [
            call(hours=4, orders=8, reward=1200),
            call(hours=5, orders=10, reward=2000),
        ])

    def test_saved_slot_is_found_when_all_records_share_a_day(self):
        root = ET.fromstring('''<hierarchy>
          <node class="android.view.View">
            <node text="24 ноября 2026" />
            <node text="10 ч · 20 заказов" /><node text="3 500 ₽" />
            <node text="Слот 3" /><node text="1 ч" />
            <node text="Отработано" /><node text="2" /><node text="Заказов" />
            <node text="Выплачено" /><node text="300&#160;₽" />
          </node>
        </hierarchy>''')
        self.assertTrue(audit.saved_entry_visible(root))

    def test_saved_slot_is_found_when_emulator_crosses_midnight(self):
        root = ET.fromstring('''<hierarchy>
          <node class="android.view.View">
            <node text="25 ноября 2026" />
            <node text="Редактировать 25 ноября 2026" />
            <node text="1 ч" /><node text="Отработано" />
            <node text="2" /><node text="Заказов" />
            <node text="Выплачено" /><node text="300&#160;₽" />
          </node>
          <node class="android.view.View">
            <node text="24 ноября 2026" />
            <node text="9 ч · 18 заказов" /><node text="3 200 ₽" />
          </node>
        </hierarchy>''')
        self.assertTrue(audit.saved_entry_visible(root))

    def test_saved_slot_values_must_belong_to_the_same_day_card(self):
        root = ET.fromstring('''<hierarchy>
          <node class="android.view.View">
            <node text="25 ноября 2026" />
            <node text="1 ч" /><node text="Отработано" />
            <node text="2" /><node text="Заказов" />
          </node>
          <node class="android.view.View">
            <node text="24 ноября 2026" />
            <node text="Выплачено" /><node text="300 ₽" />
          </node>
        </hierarchy>''')
        self.assertFalse(audit.saved_entry_visible(root))

    def test_json_backup_keeps_seed_and_new_slot_facts_exactly_once(self):
        state = {'entries': [
            {'dailyHours': 4, 'dailyOrders': 8, 'reward': 1200},
            {'dailyHours': 5, 'dailyOrders': 10, 'reward': 2000},
            {'dailyHours': 1, 'dailyOrders': 2, 'reward': 300},
        ]}
        self.assertEqual(audit.assert_synthetic_slots_persisted(state)['entryCount'], 3)

    def test_json_backup_rejects_missing_or_duplicated_slot(self):
        state = {'entries': [
            {'dailyHours': 4, 'dailyOrders': 8, 'reward': 1200},
            {'dailyHours': 5, 'dailyOrders': 10, 'reward': 2000},
            {'dailyHours': 1, 'dailyOrders': 2, 'reward': 300},
            {'dailyHours': 1, 'dailyOrders': 2, 'reward': 300},
        ]}
        with self.assertRaises(AssertionError):
            audit.assert_synthetic_slots_persisted(state)


if __name__ == '__main__':
    unittest.main()
