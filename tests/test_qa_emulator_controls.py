"""Android smoke helpers read back control state and retry only a confirmed ANR."""
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

from qa import emulator_smoke


def forecast(hours, *, active_button=True):
    root = ET.Element("hierarchy")
    for value in (str(hours).replace(".", ","), "14"):
        ET.SubElement(root, "node", {
            "class": "android.widget.EditText", "package": emulator_smoke.PACKAGE,
            "text": value, "bounds": "[0,0][144,144]",
        })
    if active_button:
        ET.SubElement(root, "node", {
            "class": "android.widget.Button", "package": emulator_smoke.PACKAGE,
            "text": "Активные часы: плюс 30 минут", "clickable": "true",
            "bounds": "[0,0][144,144]",
        })
    return root


class ForecastDurationQaTests(unittest.TestCase):
    def test_duration_adjustment_reads_back_each_half_hour_step(self):
        state = {"hours": 4.0}

        def tap(_label):
            state["hours"] += 0.5

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=lambda _name: forecast(state["hours"])), \
                patch("qa.emulator_smoke.tap_node", side_effect=tap) as tap_control, \
                patch("qa.emulator_smoke.time.sleep"):
            result = emulator_smoke.set_forecast_active_hours(4, 5, wait_seconds=0)

        self.assertEqual(str(result), "5.0")
        self.assertEqual(tap_control.call_count, 2)

    def test_duration_adjustment_retries_only_after_launcher_anr_on_same_screen(self):
        state = {"hours": 4.0, "taps": 0}

        def tap(_label):
            state["taps"] += 1
            if state["taps"] == 2:
                state["hours"] += 0.5

        def dump(_name):
            if state["taps"] == 1:
                emulator_smoke.launcher_anr_generation += 1
            return forecast(state["hours"])

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=dump), \
                patch("qa.emulator_smoke.tap_node", side_effect=tap) as tap_control, \
                patch("qa.emulator_smoke.time.sleep"):
            result = emulator_smoke.set_forecast_active_hours(4, 4.5, wait_seconds=0)

        self.assertEqual(str(result), "4.5")
        self.assertEqual(tap_control.call_count, 2)

    def test_duration_adjustment_does_not_retry_without_anr(self):
        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", return_value=forecast(4)), \
                patch("qa.emulator_smoke.tap_node") as tap_control, \
                patch("qa.emulator_smoke.time.sleep"):
            with self.assertRaisesRegex(AssertionError, "Active-hours control did not reach 4.5"):
                emulator_smoke.set_forecast_active_hours(4, 4.5, wait_seconds=0)

        tap_control.assert_called_once_with("Активные часы: плюс 30 минут")

    def test_duration_adjustment_does_not_retry_anr_after_leaving_forecast(self):
        state = {"taps": 0}

        def tap(_label):
            state["taps"] += 1

        def dump(_name):
            emulator_smoke.launcher_anr_generation += 1
            return forecast(4, active_button=False)

        with patch.object(emulator_smoke, "launcher_anr_generation", 0), \
                patch("qa.emulator_smoke.dump", side_effect=dump), \
                patch("qa.emulator_smoke.tap_node", side_effect=tap) as tap_control, \
                patch("qa.emulator_smoke.time.sleep"):
            with self.assertRaisesRegex(AssertionError, "Forecast screen changed during slider update"):
                emulator_smoke.set_forecast_active_hours(4, 4.5, wait_seconds=0)

        self.assertEqual(state["taps"], 1)
        tap_control.assert_called_once_with("Активные часы: плюс 30 минут")


if __name__ == "__main__":
    unittest.main()
