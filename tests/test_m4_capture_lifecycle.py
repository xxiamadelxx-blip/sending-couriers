import unittest
from xml.etree import ElementTree

from qa.live_capture_lifecycle import overlay_app_row, overlay_permission_allowed, overlay_setting


class CaptureLifecycleSettingsTest(unittest.TestCase):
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

    def test_app_ops_readback_distinguishes_allowed_from_default_or_ignored(self):
        self.assertTrue(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: allow; time=+1m"))
        self.assertTrue(overlay_permission_allowed("android:system_alert_window: allow"))
        self.assertFalse(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: default"))
        self.assertFalse(overlay_permission_allowed("SYSTEM_ALERT_WINDOW: ignore"))


if __name__ == "__main__":
    unittest.main()
