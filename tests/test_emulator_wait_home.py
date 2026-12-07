"""Isolated Android launcher/UiAutomator resilience tests; no emulator needed."""
import importlib.util
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import xml.etree.ElementTree as ET

MODULE = Path(__file__).resolve().parents[1] / "qa" / "emulator_smoke.py"
spec = importlib.util.spec_from_file_location("courier_emulator_smoke", MODULE)
device = importlib.util.module_from_spec(spec)
spec.loader.exec_module(device)


class WaitHomeRecoveryTests(TestCase):
    @staticmethod
    def home(title="Рабочий ритм"):
        return ET.fromstring(
            f'<hierarchy><node text="Главная" /><node text="{title}" /><node text="Прогноз" /></hierarchy>'
        )

    def test_retry_after_transient_uiautomator_nonzero_exit(self):
        root = self.home()
        with patch.object(device, "dump", side_effect=[
            RuntimeError("adb shell uiautomator dump /sdcard/window.xml: "),
            root,
        ]) as dump, patch.object(device.time, "sleep", return_value=None):
            observed = device.wait_home(seconds=5)
        self.assertIs(observed, root)
        self.assertEqual(dump.call_count, 2)

    def test_retry_after_bad_xml_snapshot(self):
        root = self.home()
        with patch.object(device, "dump", side_effect=[ET.ParseError("no element found"), root]):
            with patch.object(device.time, "sleep", return_value=None):
                self.assertIs(device.wait_home(seconds=5), root)

    def test_accepts_pinned_legacy_release_home_heading(self):
        legacy_home = self.home("Доход курьера")
        with patch.object(device, "dump", return_value=legacy_home):
            self.assertIs(device.wait_home(seconds=5), legacy_home)

    def test_navigation_tab_alone_does_not_count_as_home(self):
        history = ET.fromstring(
            '<hierarchy><node text="Главная" /><node text="История" /></hierarchy>'
        )
        home = self.home()
        with patch.object(device, "dump", side_effect=[history, home]), \
                patch.object(device.time, "sleep", return_value=None):
            self.assertIs(device.wait_home(seconds=5), home)

    def test_never_accepts_form_as_home(self):
        form = ET.fromstring('<hierarchy><node text="Главная" /><node text="Сохранить слот" /></hierarchy>')
        clock = iter([0, 0.1, 0.2, 1.1])
        with patch.object(device, "dump", return_value=form), patch.object(device.time, "monotonic", side_effect=lambda: next(clock)), patch.object(device.time, "sleep", return_value=None):
            with self.assertRaisesRegex(AssertionError, "Home screen was not observed"):
                device.wait_home(seconds=1)

    def test_all_snapshots_failing_is_still_failure(self):
        clock = iter([0, 0.1, 1.1])
        with patch.object(device, "dump", side_effect=RuntimeError("adb offline")), patch.object(device.time, "monotonic", side_effect=lambda: next(clock)), patch.object(device.time, "sleep", return_value=None):
            with self.assertRaisesRegex(AssertionError, "latest Android XML dump failed"):
                device.wait_home(seconds=1)


class AndroidSmokeOracleTests(TestCase):
    @staticmethod
    def form(focused_index=None):
        focus = lambda index: ' focused="true"' if index == focused_index else ''
        return ET.fromstring(
            '<hierarchy>' + ''.join(
                f'<node class="android.widget.EditText" package="ru.courier.finance" '
                f'bounds="[0,{index * 100}][200,{index * 100 + 80}]"{focus(index)} />'
                for index in range(7)
            ) + '</hierarchy>'
        )

    def test_form_input_focus_requires_the_requested_field(self):
        self.assertTrue(device.form_input_focused(self.form(2), 2))
        self.assertFalse(device.form_input_focused(self.form(1), 2))
        self.assertFalse(device.form_input_focused(self.form(), 2))
        self.assertFalse(device.form_input_focused(self.form(2), 7))

    def test_waits_for_target_field_focus_before_continuing(self):
        focused = self.form(2)
        clock = iter([0, 1, 2])
        with patch.object(device, "dump", side_effect=[self.form(), focused]), \
                patch.object(device.time, "monotonic", side_effect=lambda: next(clock)), \
                patch.object(device.time, "sleep", return_value=None):
            self.assertIs(device.wait_for_form_input_focus(2), focused)

    def test_focus_timeout_fails_with_target_diagnostic(self):
        clock = iter([0, 1, 6])
        with patch.object(device, "dump", return_value=self.form()), \
                patch.object(device.time, "monotonic", side_effect=lambda: next(clock)), \
                patch.object(device.time, "sleep", return_value=None):
            with self.assertRaisesRegex(AssertionError, "did not receive focus") as error:
                device.wait_for_form_input_focus(2, seconds=5)
        self.assertIn("focused", str(error.exception))

    def test_visible_node_geometry_reads_real_android_size_and_bounds(self):
        root = ET.fromstring(
            '<hierarchy>'
            '<node text="Сохранить слот" bounds="[50,120][500,200]" />'
            '<node text="Главная" bounds="[0,2300][1080,2400]" />'
            '</hierarchy>'
        )
        with patch.object(device, "adb", return_value="Physical size: 1080x2400") as adb, \
                patch.object(device, "dump", return_value=root), \
                patch.object(device, "tap_node") as tap:
            device.tap_visible_node("Сохранить слот")
        adb.assert_called_once_with("shell", "wm", "size")
        tap.assert_called_once_with("Сохранить слот")

    def test_visible_node_can_reach_a_control_beyond_six_page_scrolls(self):
        offscreen = ET.fromstring('''<hierarchy>
          <node class="android.view.View" scrollable="true" bounds="[0,0][1080,2300]" />
          <node text="История и импорт" bounds="[0,2360][1080,2450]" />
          <node text="Главная" bounds="[0,2300][1080,2400]" />
        </hierarchy>''')
        visible = ET.fromstring('''<hierarchy>
          <node class="android.view.View" scrollable="true" bounds="[0,0][1080,2300]" />
          <node text="История и импорт" bounds="[0,900][1080,990]" />
          <node text="Главная" bounds="[0,2300][1080,2400]" />
        </hierarchy>''')
        current = {"root": offscreen, "swipes": 0}

        def adb(*args, **kwargs):
            if args[:3] == ("shell", "input", "swipe"):
                current["swipes"] += 1
                if current["swipes"] == 8:
                    current["root"] = visible
            elif args[:3] != ("shell", "wm", "size"):
                raise AssertionError(args)
            return "Physical size: 1080x2400"

        with patch.object(device, "adb", side_effect=adb), \
                patch.object(device, "dump", side_effect=lambda _name: current["root"]), \
                patch.object(device, "tap_node") as tap:
            device.tap_visible_node("История и импорт")

        self.assertEqual(current["swipes"], 8)
        tap.assert_called_once_with("История и импорт")

    def test_xlsx_import_returns_to_app_and_checks_saved_facts(self):
        smoke = MODULE.with_name("xlsx_import_smoke.py").read_text(encoding="utf-8")
        self.assertIn('wait_node("Прогноз", 20)', smoke)
        self.assertIn("def assert_imported(forecast):", smoke)
        self.assertIn("assert_imported(exported_forecast())", smoke)
        self.assertIn("Repeated XLSX import changed order facts", smoke)

    def test_add_slot_never_taps_reward_field_outside_scroll_view(self):
        offscreen = ET.fromstring('''<hierarchy>
          <node class="android.view.View" scrollable="true" bounds="[33,407][1047,1670]">
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,1169][528,1334]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[552,1169][1044,1334]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,1670][1044,1838]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,0][528,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[552,0][1044,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[0,0][0,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[0,0][0,0]" />
          </node>
          <node text="Сохранить слот" bounds="[36,1709][1044,1874]" />
        </hierarchy>''')
        visible = ET.fromstring('''<hierarchy>
          <node class="android.view.View" scrollable="true" bounds="[33,407][1047,1670]">
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,400][528,565]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[552,400][1044,565]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,900][1044,1065]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[36,0][528,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[552,0][1044,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[0,0][0,0]" />
            <node class="android.widget.EditText" package="ru.courier.finance" bounds="[0,0][0,0]" />
          </node>
          <node text="Сохранить слот" bounds="[36,1709][1044,1874]" />
        </hierarchy>''')
        current = {"root": offscreen}
        taps = []
        sequence = []

        def adb(*args, **kwargs):
            if args[:3] == ("shell", "input", "swipe"):
                current["root"] = visible
            elif args[:3] == ("shell", "input", "tap"):
                taps.append((int(args[3]), int(args[4])))
                sequence.append("tap")
                focused = ET.fromstring(ET.tostring(current["root"]))
                fields = [n for n in focused.iter("node")
                          if n.get("class") == "android.widget.EditText"
                          and n.get("package") == "ru.courier.finance"]
                for field in fields:
                    field.attrib.pop("focused", None)
                fields[2].set("focused", "true")
                current["root"] = focused
            elif args[:3] == ("shell", "input", "text"):
                sequence.append("text")
                typed = ET.fromstring(ET.tostring(current["root"]))
                fields = [n for n in typed.iter("node")
                          if n.get("class") == "android.widget.EditText"
                          and n.get("package") == "ru.courier.finance"]
                fields[2].set("text", args[3])
                current["root"] = typed
            elif args[:3] == ("shell", "input", "keyevent"):
                sequence.append("back")
            return ""

        original_wait = device.wait_for_form_input_focus

        def wait_for_focus(index):
            sequence.append("focus")
            return original_wait(index)

        with patch.object(device, "dump", side_effect=lambda _name: current["root"]), \
                patch.object(device, "adb", side_effect=adb), \
                patch.object(device, "wait_for_form_input_focus", side_effect=wait_for_focus):
            device.fill_field(2, 2000)

        self.assertEqual(len(taps), 1)
        self.assertGreaterEqual(taps[0][1], 407)
        self.assertLess(taps[0][1], 1670)
        self.assertEqual(sequence, ["tap", "focus", "text", "back"])


class LostAndroidInputTests(TestCase):
    def filled_form(self, value):
        root = AndroidSmokeOracleTests.form(focused_index=1)
        list(root.iter('node'))[1].set('text', value)
        ET.SubElement(root, 'node', text='Сохранить слот', package=device.PACKAGE)
        return root

    def test_unchanged_field_is_retried_only_after_launcher_dialog(self):
        for shown, anr, expected_attempts in [
            ('', True, 2), ('', False, 1), ('9', True, 2), ('9', False, 1)
        ]:
            with self.subTest(shown=shown, anr=anr):
                state = iter([self.filled_form(shown), self.filled_form('8')])
                def dump(name):
                    if name == 'filled-1' and anr:
                        device.launcher_anr_generation += 1
                    return next(state)
                with patch.object(device, "launcher_anr_generation", 0), \
                        patch.object(device, "tap_form_input") as tap, \
                        patch.object(device, "wait_for_form_input_focus"), \
                        patch.object(device, "adb"), patch.object(device, "dump", side_effect=dump):
                    if expected_attempts == 2:
                        device.fill_field(1, 8)
                    else:
                        with self.assertRaisesRegex(AssertionError, 'Input 1 did not retain 8'):
                            device.fill_field(1, 8)
                    self.assertEqual(tap.call_count, expected_attempts)

    def test_document_requires_prior_launcher_dialog_and_same_documentsui_row(self):
        for anr, package, expected_taps in [(True, 'com.android.documentsui', 2),
                                           (False, 'com.android.documentsui', 1),
                                           (True, 'other.app', 0)]:
            with self.subTest(anr=anr, package=package):
                picker = ET.fromstring(f'<hierarchy><node package="{package}" '
                                       'text="fixture.json" resource-id="android:id/title" enabled="true" '
                                       'bounds="[0,0][100,40]" /></hierarchy>')
                result = ET.fromstring('<hierarchy><node text="Импорт данных" /></hierarchy>')
                calls = iter([0, 1])
                def wait(_label, _seconds):
                    if next(calls) == 0:
                        if anr:
                            device.launcher_anr_generation += 1
                        raise AssertionError('Import view not seen')
                    return result
                with patch.object(device, 'launcher_anr_generation', 0), \
                        patch.object(device, 'tap_node') as tap, \
                        patch.object(device, 'adb') as adb, \
                        patch.object(device, 'wait_node', side_effect=wait), \
                        patch.object(device, 'dump', return_value=picker):
                    if expected_taps == 2:
                        self.assertIs(device.pick_document('fixture.json', 'Импорт данных'), result)
                    else:
                        expected_error = 'Import view not seen' if not anr else 'row is missing or changed'
                        with self.assertRaisesRegex(AssertionError, expected_error):
                            device.pick_document('fixture.json', 'Импорт данных')
                    tap.assert_not_called()
                    self.assertEqual(adb.call_count, expected_taps)


class RestHistoryNavigationTests(TestCase):
    @staticmethod
    def screen(*texts, package=device.PACKAGE):
        root = ET.Element('hierarchy')
        for label in texts:
            ET.SubElement(root, 'node', text=label, package=package, enabled='true')
        return root

    def test_history_retry_only_after_launcher_dialog_on_original_period_screen(self):
        for anr, source, taps in [
            (True, self.screen('Итоги периода', 'Записи периода'), 2),
            (False, self.screen('Итоги периода', 'Записи периода'), 1),
            (True, self.screen('Записи периода'), 1),
        ]:
            with self.subTest(anr=anr, taps=taps):
                attempts = iter([0, 1])
                history = self.screen('История', 'Вознаграждение', '0 ₽')
                def wait(_label):
                    if next(attempts) == 0:
                        if anr:
                            device.launcher_anr_generation += 1
                        raise AssertionError('History not seen')
                    return history
                def dump(name):
                    return source if name.endswith('source') else history
                with patch.object(device, 'launcher_anr_generation', 0), \
                        patch.object(device, 'tap_visible_node') as tap, \
                        patch.object(device, 'wait_node', side_effect=wait), \
                        patch.object(device, 'dump', side_effect=dump):
                    if taps == 2:
                        self.assertIs(device.open_rest_history(), history)
                    else:
                        with self.assertRaisesRegex(AssertionError, 'History not seen'):
                            device.open_rest_history()
                    self.assertEqual(tap.call_count, taps)

    def test_history_requires_zero_reward_not_zero_tips_or_a_wrong_screen(self):
        device.assert_zero_reward_in_history(
            self.screen('История', 'Вознаграждение', '0\xa0₽', 'Чаевые', '0 ₽'))
        with self.assertRaisesRegex(AssertionError, 'Zero reward'):
            device.assert_zero_reward_in_history(
                self.screen('История', 'Вознаграждение', '1 200 ₽', 'Чаевые', '0 ₽'))
        with self.assertRaisesRegex(AssertionError, 'not checked on the history screen'):
            device.assert_zero_reward_in_history(
                self.screen('Период', 'Вознаграждение', '0 ₽'))


class LauncherAnrTests(TestCase):
    @staticmethod
    def dialog(title="Quickstep isn't responding", package="android", bounds="[600,800][800,1000]"):
        return ET.fromstring(f"""<hierarchy>
          <node package="{package}" resource-id="android:id/alertTitle" text="{title}" />
          <node package="android" resource-id="android:id/aerr_close" text="Close app" bounds="[10,10][50,50]" />
          <node package="android" resource-id="android:id/aerr_wait" text="Wait" bounds="{bounds}" />
        </hierarchy>""")

    def test_waits_instead_of_restarting_the_launcher(self):
        with patch.object(device, "adb") as adb, patch.object(device.time, "sleep"):
            self.assertTrue(device.dismiss_launcher_anr(self.dialog()))
        adb.assert_called_once_with("shell", "input", "tap", "700", "900")

    def test_does_not_dismiss_foreign_dialogs_or_invalid_targets(self):
        dialogs = (self.dialog(package="ru.courier.finance.transfer"),
                   self.dialog(title="Courier Finance isn't responding"),
                   self.dialog(bounds="[20,20][20,20]"))
        with patch.object(device, "adb") as adb:
            for dialog in dialogs:
                self.assertFalse(device.dismiss_launcher_anr(dialog))
        adb.assert_not_called()

    def test_snapshot_retries_launcher_at_any_phase_and_clears_stale_device_xml(self):
        from tempfile import TemporaryDirectory
        launcher = ET.tostring(self.dialog(), encoding="unicode")
        form = '<hierarchy><node package="ru.courier.finance.transfer" text="Сохранить слот" /></hierarchy>'
        with TemporaryDirectory() as out, patch.object(device, "OUT", Path(out)), \
                patch.object(device, "adb", side_effect=["", launcher, "", "", form]) as adb, \
                patch.object(device.time, "sleep"):
            self.assertEqual(device.find_node(device.dump("editing"), "Сохранить слот").get("package"),
                             "ru.courier.finance.transfer")
            self.assertEqual((Path(out) / "editing.xml").read_text(), form)
            self.assertTrue((Path(out) / "editing-launcher-anr-0.xml").is_file())
            commands = [call.args for call in adb.call_args_list]
            fresh = ("shell", "rm -f /sdcard/window.xml && uiautomator dump /sdcard/window.xml")
            self.assertEqual(commands.count(fresh), 2)

    def test_snapshot_retries_exact_missing_device_file_and_uses_fresh_hierarchy(self):
        from tempfile import TemporaryDirectory
        missing = "cat: /sdcard/window.xml: No such file or directory\n"
        fresh = '<hierarchy><node package="ru.courier.finance" text="Записи периода" /></hierarchy>'
        with TemporaryDirectory() as out, patch.object(device, "OUT", Path(out)), \
                patch.object(device, "adb", side_effect=["ERROR: could not get idle state", missing, "", fresh]) as adb, \
                patch.object(device.time, "sleep"):
            self.assertIsNotNone(device.find_node(device.dump("history"), "Записи периода"))
            self.assertEqual((Path(out) / "history.xml").read_text(), fresh)
            self.assertIn(missing, (Path(out) / "history-missing-0.txt").read_text())
            self.assertEqual([call.args for call in adb.call_args_list].count(
                ("shell", "rm -f /sdcard/window.xml && uiautomator dump /sdcard/window.xml")), 2)

    def test_no_snapshot_after_four_attempts_is_failure(self):
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as out, patch.object(device, "OUT", Path(out)), \
                patch.object(device, "adb", return_value="") as adb, patch.object(device.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "did not produce the fresh hierarchy.*after four attempts"):
                device.dump("history")
            self.assertEqual(adb.call_count, 8)
            self.assertEqual(len(list(Path(out).glob("history-missing-*.txt"))), 4)

    def test_other_malformed_snapshot_fails_without_retry(self):
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as out, patch.object(device, "OUT", Path(out)), \
                patch.object(device, "adb", side_effect=["", "<different-root />"]) as adb:
            with self.assertRaisesRegex(ET.ParseError, "Unexpected Android UI root"):
                device.dump("history")
            self.assertEqual(adb.call_count, 2)
