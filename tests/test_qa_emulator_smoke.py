"""Bounded QA retries are allowed only after the exact Android launcher ANR."""
import unittest
from unittest.mock import call, patch
import xml.etree.ElementTree as ET

from qa import emulator_smoke


def hierarchy(text, package="ru.courier.finance", **attrs):
    values = {"text": text, "package": package}
    values.update(attrs)
    node = ET.Element("node", values)
    root = ET.Element("hierarchy")
    root.append(node)
    return root


class AndroidQaRetryTests(unittest.TestCase):
    def test_fill_field_retries_unchanged_zero_only_after_launcher_anr(self):
        def form(value):
            root = ET.Element("hierarchy")
            for index in range(7):
                ET.SubElement(root, "node", {
                    "class": "android.widget.EditText", "package": emulator_smoke.PACKAGE,
                    "text": str(value) if index == 1 else "", "bounds": "[0,0][144,144]",
                })
            ET.SubElement(root, "node", {
                "class": "android.widget.Button", "package": emulator_smoke.PACKAGE,
                "text": "Сохранить слот", "clickable": "true", "bounds": "[0,0][300,144]",
            })
            return root

        def dump(name):
            if name == "filled-1":
                emulator_smoke.launcher_anr_generation += 1
                return form(0)
            return form(10)

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.tap_form_input") as tap, \
                patch("qa.emulator_smoke.wait_for_form_input_focus"), \
                patch("qa.emulator_smoke.adb"), \
                patch("qa.emulator_smoke.dump", side_effect=dump) as read:
            emulator_smoke.fill_field(1, 10)

        self.assertEqual(read.call_count, 2)
        self.assertEqual(tap.call_count, 2)

    def test_fill_field_does_not_retry_unchanged_value_without_launcher_anr(self):
        root = ET.Element("hierarchy")
        for index in range(7):
            ET.SubElement(root, "node", {
                "class": "android.widget.EditText", "package": emulator_smoke.PACKAGE,
                "text": "0" if index == 1 else "", "bounds": "[0,0][144,144]",
            })
        ET.SubElement(root, "node", {
            "class": "android.widget.Button", "package": emulator_smoke.PACKAGE,
            "text": "Сохранить слот", "clickable": "true", "bounds": "[0,0][300,144]",
        })

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.tap_form_input") as tap, \
                patch("qa.emulator_smoke.wait_for_form_input_focus"), \
                patch("qa.emulator_smoke.adb"), \
                patch("qa.emulator_smoke.dump", return_value=root) as read:
            with self.assertRaisesRegex(AssertionError, "Input 1 did not retain 10: 0"):
                emulator_smoke.fill_field(1, 10)

        self.assertEqual(read.call_count, 1)
        self.assertEqual(tap.call_count, 1)

    def test_fill_field_replaces_existing_default_before_typing(self):
        root = ET.Element("hierarchy")
        for index in range(7):
            ET.SubElement(root, "node", {
                "class": "android.widget.EditText", "package": emulator_smoke.PACKAGE,
                "text": "10" if index == 1 else "", "bounds": "[0,0][144,144]",
            })
        ET.SubElement(root, "node", {
            "class": "android.widget.Button", "package": emulator_smoke.PACKAGE,
            "text": "Сохранить слот", "clickable": "true", "bounds": "[0,0][300,144]",
        })

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.tap_form_input"), \
                patch("qa.emulator_smoke.wait_for_form_input_focus"), \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.dump", return_value=root):
            emulator_smoke.fill_field(1, 10)

        self.assertEqual(adb.call_args_list[:3], [
            call("shell", "input", "keycombination", "113", "29"),
            call("shell", "input", "text", "10"),
            call("shell", "input", "keyevent", "4"),
        ])

    def test_fill_field_does_not_retry_after_anr_if_slot_form_is_gone(self):
        root = hierarchy("Прогноз", package=emulator_smoke.PACKAGE)

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.tap_form_input"), \
                patch("qa.emulator_smoke.wait_for_form_input_focus"), \
                patch("qa.emulator_smoke.adb"), \
                patch("qa.emulator_smoke.dump", side_effect=lambda _name: (
                    setattr(emulator_smoke, "launcher_anr_generation", 1) or root
                )) as read:
            with self.assertRaisesRegex(AssertionError, "Input 1 did not retain 10: missing"):
                emulator_smoke.fill_field(1, 10)

        self.assertEqual(read.call_count, 1)

    def test_theme_retries_once_only_after_launcher_anr_and_same_toggle_remains(self):
        def dump(name):
            if name == "theme-current":
                return hierarchy("Включить ночную тему", enabled="true")
            if name == "theme-verified":
                emulator_smoke.launcher_anr_generation += 1
                return hierarchy("Включить ночную тему", enabled="true")
            return hierarchy("Включить дневную тему", enabled="true")

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=dump), \
                patch("qa.emulator_smoke.tap_node") as tap:
            emulator_smoke.ensure_theme("dark")

        self.assertEqual(tap.call_args_list, [call("Включить ночную тему")] * 2)

    def test_theme_does_not_retry_without_observed_launcher_anr(self):
        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=[
                    hierarchy("Включить ночную тему", enabled="true"),
                    hierarchy("Включить ночную тему", enabled="true")
                ]), patch("qa.emulator_smoke.tap_node") as tap:
            with self.assertRaisesRegex(AssertionError, "Theme was not applied: dark"):
                emulator_smoke.ensure_theme("dark")

        tap.assert_called_once_with("Включить ночную тему")

    def test_theme_does_not_retry_when_launcher_anr_changes_the_visible_screen(self):
        def dump(name):
            if name == "theme-current":
                return hierarchy("Включить ночную тему", enabled="true")
            emulator_smoke.launcher_anr_generation += 1
            return hierarchy("История", package="ru.courier.finance", enabled="true")

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=dump), \
                patch("qa.emulator_smoke.tap_node") as tap:
            with self.assertRaisesRegex(AssertionError, "Launcher ANR changed the screen"):
                emulator_smoke.ensure_theme("dark")

        tap.assert_called_once_with("Включить ночную тему")

    def test_tap_visible_node_can_scroll_back_to_a_control_above_current_position(self):
        root = ET.fromstring(
            '<hierarchy>'
            '<node text="Факт" clickable="true" bounds="[0,0][0,0]" />'
            '<node text="Главная" bounds="[0,2045][1080,2258]" />'
            '</hierarchy>')
        calls = []

        def adb(*args, **_kwargs):
            if args == ("shell", "wm", "size"):
                return "Physical size: 1080x2400"
            calls.append(args)
            return ""

        with patch("qa.emulator_smoke.adb", side_effect=adb), \
                patch("qa.emulator_smoke.dump", return_value=root):
            with self.assertRaisesRegex(AssertionError, "did not enter the visible area"):
                emulator_smoke.tap_visible_node("Факт", attempts=1, direction="up")

        self.assertIn(("shell", "input", "swipe", "540", "720", "540", "1872", "350"), calls)

    def test_document_selection_retries_twice_only_on_same_enabled_documentsui_row(self):
        row = hierarchy("Courier-QA.json", package="com.android.documentsui",
                        **{"resource-id": "android:id/title", "enabled": "true",
                           "bounds": "[0,0][100,40]"})
        waits = 0

        def wait_node(*_args):
            nonlocal waits
            waits += 1
            if waits <= 2:
                emulator_smoke.launcher_anr_generation += 1
                raise AssertionError("launcher interrupted document launch")
            return "loaded screen", "Импорт данных"

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=row) as dump, \
                patch("qa.emulator_smoke.tap_node") as tap, \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.wait_node", side_effect=wait_node):
            result = emulator_smoke.pick_document("Courier-QA.json", "Импорт данных")

        self.assertEqual(result, ("loaded screen", "Импорт данных"))
        self.assertEqual(waits, 3)
        tap.assert_not_called()
        self.assertEqual(adb.call_count, 3)
        self.assertEqual(dump.call_count, 3)

    def test_document_selection_never_retries_without_launcher_anr(self):
        row = hierarchy("Courier-QA.json", package="com.android.documentsui",
                        **{"resource-id": "android:id/title", "enabled": "true",
                           "bounds": "[0,0][100,40]"})
        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=row) as dump, \
                patch("qa.emulator_smoke.tap_node") as tap, \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.wait_node", side_effect=AssertionError("no result")):
            with self.assertRaisesRegex(AssertionError, "no result"):
                emulator_smoke.pick_document("Courier-QA.json", "Импорт данных")

        tap.assert_not_called()
        self.assertEqual(adb.call_count, 1)
        dump.assert_called_once_with("document-selection-before")

    def test_document_selection_stops_after_two_launcher_retries(self):
        row = hierarchy("Courier-QA.json", package="com.android.documentsui",
                        **{"resource-id": "android:id/title", "enabled": "true",
                           "bounds": "[0,0][100,40]"})

        def interrupted(*_args):
            emulator_smoke.launcher_anr_generation += 1
            raise AssertionError("launcher interrupted document launch")

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=row) as dump, \
                patch("qa.emulator_smoke.tap_node") as tap, \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.wait_node", side_effect=interrupted) as wait:
            with self.assertRaisesRegex(AssertionError, "launcher interrupted"):
                emulator_smoke.pick_document("Courier-QA.json", "Импорт данных")

        self.assertEqual(wait.call_count, 3)
        tap.assert_not_called()
        self.assertEqual(adb.call_count, 3)
        self.assertEqual(dump.call_count, 4)

    def test_document_selection_never_retries_a_different_picker_row(self):
        different = hierarchy("Different.json", package="com.android.documentsui",
                              **{"resource-id": "android:id/title", "enabled": "true",
                                 "bounds": "[0,0][100,40]"})

        def interrupted(*_args):
            emulator_smoke.launcher_anr_generation += 1
            raise AssertionError("launcher interrupted document launch")

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=different), \
                patch("qa.emulator_smoke.tap_node") as tap, \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.wait_node", side_effect=interrupted):
            with self.assertRaisesRegex(AssertionError, "row is missing or changed"):
                emulator_smoke.pick_document("Courier-QA.json", "Импорт данных")

        tap.assert_not_called()
        adb.assert_not_called()

    def test_documentsui_retry_taps_the_clickable_row_parent(self):
        root = ET.fromstring('''<hierarchy>
          <node package="com.android.documentsui" clickable="true" enabled="true" bounds="[10,20][210,120]">
            <node package="com.android.documentsui" text="Courier-QA.json" resource-id="android:id/title"
              enabled="true" clickable="false" bounds="[20,40][100,80]" />
          </node></hierarchy>''')
        with patch("qa.emulator_smoke.adb") as adb:
            emulator_smoke._tap_documentsui_row(root, "Courier-QA.json")

        adb.assert_called_once_with("shell", "input", "tap", "110", "70")

    def test_documentsui_open_action_only_uses_enabled_picker_buttons(self):
        root = ET.fromstring('''<hierarchy>
          <node package="com.android.documentsui" text="Open" class="android.widget.Button"
            resource-id="com.android.documentsui:id/action_menu_open" clickable="true" enabled="true"
            bounds="[0,0][100,60]" />
          <node package="other.app" text="Open" clickable="true" enabled="true" bounds="[0,0][100,60]" />
        </hierarchy>''')
        with patch("qa.emulator_smoke.adb") as adb:
            self.assertTrue(emulator_smoke._tap_documentsui_open_action(root))
        adb.assert_called_once_with("shell", "input", "tap", "50", "30")

    def test_document_selection_retries_with_visible_open_action_after_launcher_anr(self):
        picker = ET.fromstring('''<hierarchy>
          <node package="com.android.documentsui" text="Courier-QA.json" resource-id="android:id/title"
            enabled="true" bounds="[10,20][210,60]" />
          <node package="com.android.documentsui" text="Open" class="android.widget.Button"
            clickable="true" enabled="true" bounds="[0,100][100,160]" />
        </hierarchy>''')
        waits = 0

        def wait_node(*_args):
            nonlocal waits
            waits += 1
            if waits == 1:
                emulator_smoke.launcher_anr_generation += 1
                raise AssertionError("launcher interrupted document launch")
            return "loaded screen", "Импорт данных"

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=picker), \
                patch("qa.emulator_smoke.adb") as adb, \
                patch("qa.emulator_smoke.wait_node", side_effect=wait_node):
            result = emulator_smoke.pick_document("Courier-QA.json", "Импорт данных")

        self.assertEqual(result, ("loaded screen", "Импорт данных"))
        self.assertEqual(waits, 2)
        self.assertEqual(adb.call_args_list, [
            call("shell", "input", "tap", "110", "40"),
            call("shell", "input", "tap", "50", "130"),
        ])


if __name__ == "__main__":
    unittest.main()
