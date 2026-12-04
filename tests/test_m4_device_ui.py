"""Exercise the actual post-restart screen gate with deterministic adb output."""
import subprocess
from pathlib import Path
from unittest import TestCase

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / ".github" / "scripts" / "m4-device-ui.sh"
APP = '<hierarchy><node package="ru.courier.finance.m4probe" text="M4 FORECAST RESTART PASS" /></hierarchy>'
DIALOG = """<hierarchy>
<node package="android" text="Quickstep isn't responding" />
<node package="android" text="Wait" resource-id="android:id/aerr_wait" bounds="[10,20][30,60]" />
</hierarchy>"""


class M4DeviceUiTests(TestCase):
    def run_shell(self, command, *args, input=None):
        return subprocess.run(
            ['bash', '-c', f'set -euo pipefail; source "$1"; shift; {command}',
             'test', str(SCRIPT), *args],
            input=input, text=True, capture_output=True, timeout=10,
        )

    def test_only_the_system_launcher_wait_action_is_eligible(self):
        accepted = self.run_shell('launcher_anr_wait_coords', input=DIALOG)
        self.assertEqual((accepted.returncode, accepted.stdout.strip()), (0, "20 40"))
        for bad in (
            DIALOG.replace('Quickstep', 'Courier Finance'),
            DIALOG.replace('package="android"', 'package="fake"'),
            DIALOG.replace('text="Wait"', 'text="Close app"'),
            DIALOG.replace('[30,60]', '[10,20]'),
            'broken xml',
        ):
            with self.subTest(bad=bad):
                self.assertNotEqual(self.run_shell('launcher_anr_wait_coords', input=bad).returncode, 0)

    def test_restart_requires_visible_result_even_after_dismissing_launcher(self):
        command = '''
        package=ru.courier.finance.m4probe
        dialog="$1"; next_screen="$2"; seen=0
        read_probe_window() {
          if [[ -f "$TEST_FLAG" ]]; then printf '%s' "$next_screen"; else printf '%s' "$dialog"; fi
        }
        timeout() {
          [[ "$*" == "8s adb shell input tap 20 40" ]] || return 1
          : > "$TEST_FLAG"
        }
        sleep() { :; }
        fail_with_diagnostics() { echo "diagnostics"; }
        TEST_FLAG=$(mktemp); rm -f "$TEST_FLAG"
        trap 'rm -f "$TEST_FLAG"' EXIT
        wait_for_marker "M4 FORECAST RESTART PASS" "M4 FORECAST RESTART FAIL" 3
        '''
        good = self.run_shell(command, DIALOG, APP)
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertIn("tapping its Wait action", good.stdout)
        self.assertIn("M4 FORECAST RESTART PASS", good.stdout)
        for screen in (
            '<hierarchy />',
            APP.replace('ru.courier.finance.m4probe', 'unrelated.package'),
            APP.replace('RESTART PASS', 'RESTART FAIL'),
        ):
            with self.subTest(screen=screen):
                bad = self.run_shell(command, DIALOG, screen)
                self.assertNotEqual(bad.returncode, 0)
                self.assertIn("diagnostics", bad.stdout)

    def test_stale_xml_is_not_read_after_failed_dump(self):
        result = self.run_shell('''
        window=/sdcard/m4-window.xml
        timeout() {
          case "$*" in
            *"rm -f"*) return 0 ;;
            *"uiautomator dump"*) return 1 ;;
            *"shell cat"*) echo "M4 FORECAST RESTART PASS"; return 0 ;;
          esac
        }
        read_probe_window
        ''')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, '')
