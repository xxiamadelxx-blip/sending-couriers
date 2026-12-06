import unittest
from xml.etree import ElementTree

from unittest.mock import patch

from qa.live_capture_lifecycle import (
    dismiss_launcher_anr,
    overlay_app_row,
    overlay_permission_allowed,
    overlay_setting,
    settings_target,
    wait_for,
)


class CaptureLifecycleSettingsTest(unittest.TestCase):
    def test_wait_for_accepts_android_settings_leaf_node(self):
        leaf = ElementTree.fromstring(
            '<node package="com.android.settings" text="Allow display over other apps" />')

        self.assertIs(wait_for("leaf node was discarded", lambda: leaf, seconds=0.01), leaf)

    def test_only_waits_for_the_system_launcher_anr(self):
        dialog = [
            ElementTree.fromstring(
                '<node package="android" class="android.widget.TextView" '
                'resource-id="android:id/alertTitle" text="Quickstep isn\'t responding" />'),
            ElementTree.fromstring(
                '<node package="android" class="android.widget.Button" '
                'resource-id="android:id/aerr_wait" text="Wait" bounds="[10,20][50,60]" />'),
            ElementTree.fromstring(
                '<node package="android" class="android.widget.Button" '
                'resource-id="android:id/aerr_close" text="Close app" bounds="[60,20][100,60]" />'),
        ]
        with patch("qa.live_capture_lifecycle.tap") as tap, \
                patch("qa.live_capture_lifecycle.time.sleep") as sleep:
            self.assertTrue(dismiss_launcher_anr(dialog))
        tap.assert_called_once_with(("30", "40"))
        sleep.assert_called_once_with(1)

        foreign = [ElementTree.fromstring(
            '<node package="ru.courier.finance.m4probe" '
            'resource-id="android:id/alertTitle" text="Quickstep isn\'t responding" />'),
            *dialog[1:]]
        without_wait = [dialog[0], dialog[2]]
        invalid_wait = [dialog[0], ElementTree.fromstring(
            '<node package="android" resource-id="android:id/aerr_wait" '
            'text="Wait" bounds="[10,20][10,20]" />')]
        with patch("qa.live_capture_lifecycle.tap") as tap:
            self.assertFalse(dismiss_launcher_anr(foreign))
            self.assertFalse(dismiss_launcher_anr(without_wait))
            self.assertFalse(dismiss_launcher_anr(invalid_wait))
        tap.assert_not_called()

    def test_android_15_overlay_row_is_used_when_no_switch_node_is_exposed(self):
        nodes = [
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Courier Income" bounds="[0,0][300,50]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Allow display over other apps" bounds="[20,180][600,250]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Display over other apps" bounds="[20,80][600,140]" />'),
        ]

        target = overlay_setting(nodes)

        self.assertIsNotNone(target)
        self.assertEqual(target.get("text"), "Allow display over other apps")

    def test_android_15_clickable_per_app_overlay_row_is_supported(self):
        nodes = [
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Courier Income" bounds="[0,0][300,50]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Not allowed" bounds="[20,120][300,170]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Display over other apps" clickable="true" bounds="[20,180][600,250]" />'),
        ]

        target = overlay_setting(nodes)

        self.assertIsNotNone(target)
        self.assertEqual(target.get("text"), "Display over other apps")

    def test_android_15_permission_switch_wins_when_settings_has_other_switches(self):
        unrelated = ElementTree.fromstring(
            '<node package="com.android.settings" class="android.widget.Switch" '
            'text="Phone" checkable="true" checked="true" bounds="[10,20][50,60]" />')
        overlay = ElementTree.fromstring(
            '<node package="com.android.settings" class="android.widget.Switch" '
            'content-desc="Display over other apps" checkable="true" checked="false" '
            'bounds="[60,20][100,60]" />')

        self.assertIs(overlay_setting([unrelated, overlay]), overlay)

    def test_accessible_switch_remains_preferred_when_android_exposes_one(self):
        switch = ElementTree.fromstring(
            '<node package="com.android.settings" class="android.widget.Switch" '
            'text="Allow display over other apps" checkable="true" checked="false" '
            'bounds="[500,180][600,250]" />')

        self.assertIs(overlay_setting([switch]), switch)

    def test_android_15_app_list_heading_is_not_mistaken_for_the_permission_control(self):
        nodes = [
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Display over other apps" bounds="[20,80][600,140]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Courier Income" bounds="[20,180][600,260]" />'),
        ]

        self.assertIsNone(overlay_setting(nodes))
        self.assertEqual(overlay_app_row(nodes).get("text"), "Courier Income")

    def test_android_15_app_list_returns_the_real_app_row_for_navigation(self):
        nodes = [
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Display over other apps" bounds="[64,406][1037,638]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Courier Income" clickable="false" bounds="[189,733][561,795]" />'),
            ElementTree.fromstring(
                '<node package="com.android.settings" class="android.widget.TextView" '
                'text="Not allowed" bounds="[189,800][387,843]" />'),
        ]

        kind, target = settings_target(nodes)

        self.assertEqual(kind, "app")
        self.assertEqual(target.get("text"), "Courier Income")

    def test_app_ops_readback_distinguishes_allowed_from_default_or_ignored(self):
        self.assertTrue(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: allow; time=+1m"))
        self.assertTrue(overlay_permission_allowed("android:system_alert_window: allow"))
        self.assertFalse(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: default"))
        self.assertFalse(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: ignore"))


if __name__ == "__main__":
    unittest.main()
