"""Pin Android source contracts and release-candidate metadata."""
import pathlib
import re
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
JAVA = ANDROID / "src/ru/courier/finance"
NS = "{http://schemas.android.com/apk/res/android}"


class AndroidReleaseContractTest(unittest.TestCase):
    def test_android_permissions_and_backup_contract(self):
        manifest = ET.parse(ANDROID / "AndroidManifest.xml").getroot()
        tool_attributes = {name for element in manifest.iter() for name in element.attrib}
        self.assertIn("{http://schemas.android.com/tools}node", tool_attributes)
        self.assertIn("{http://schemas.android.com/tools}replace", tool_attributes)
        self.assertEqual(
            {element.attrib[NS + "name"] for element in manifest.findall("uses-permission")},
            {"android.permission.INTERNET", "android.permission.FOREGROUND_SERVICE",
             "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
             "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION",
             "android.permission.SYSTEM_ALERT_WINDOW"},
        )
        app = manifest.find("application")
        capture = next(node for node in app.findall("service") if node.get(NS + "name")==".LiveCaptureService")
        self.assertEqual(capture.get(NS + "exported"), "false")
        self.assertEqual(capture.get(NS + "foregroundServiceType"), "mediaProjection")
        self.assertEqual(app.get(NS + "allowBackup"), "true")
        self.assertEqual(app.get(NS + "fullBackupContent"), "@xml/backup_rules")
        self.assertEqual(app.get(NS + "dataExtractionRules"), "@xml/data_extraction_rules")

    def test_webview_bridge_signatures_and_callbacks(self):
        native = (JAVA / "MainActivity.java").read_text(encoding="utf-8")
        web = (ROOT / "web/app.mjs").read_text(encoding="utf-8")
        signatures = re.findall(r"@JavascriptInterface\s+public\s+(\w+)\s+(\w+)\(([^)]*)\)", native)
        actual = {
            name: (returns, tuple(arg.split()[0] for arg in args.split(",") if arg.strip()))
            for returns, name, args in signatures
        }
        self.assertEqual(len(signatures), len(actual), "The JavaScript bridge must not overload names")
        self.assertEqual(actual, {
            "fontScale": ("double", ()),
            "applyTheme": ("void", ("String",)),
            "feedback": ("void", ("String", "boolean", "boolean")),
            "readState": ("String", ()),
            "readSlotDraft": ("String", ()),
            "saveSlotDraft": ("void", ("String",)),
            "clearSlotDraft": ("void", ()),
            "readVideoOrderEvidence": ("String", ("String",)),
            "writeState": ("boolean", ("String",)),
            "pendingNativeForecasts": ("String", ()),
            "pendingVideoResults": ("String", ()),
            "acknowledgeVideoImport": ("boolean", ("String",)),
            "ready": ("void", ()),
            "startLiveCapture": ("void", ("String", "String")),
            "pendingLiveCapture": ("String", ()),
            "correctLiveCapture": ("boolean", ("String", "int", "String", "String", "String")),
            "clearLiveCapture": ("boolean", ("String",)),
            "importVideo": ("void", ()),
            "importData": ("void", ()),
            "importForecast": ("void", ()),
            "fetchWeather": ("void", ("String", "String")),
            "exportFile": ("void", ("String", "String", "String", "String")),
        })
        self.assertRegex(native, r'addJavascriptInterface\s*\([^,]+,\s*"CourierNative"\s*\)')
        for callback in ("receiveImport", "receiveForecastImport", "receiveVideoImport", "receiveWeather", "reviewLiveCapture"):
            with self.subTest(callback=callback):
                self.assertRegex(native, rf"\bwindow\.{callback}\b")
                self.assertRegex(web, rf"(?m)^window\.{callback}\s*=\s*")

    def test_refactor_does_not_change_database_identity(self):
        source = (JAVA / "CourierDatabase.java").read_text(encoding="utf-8")
        self.assertRegex(source, r'\bFILE_NAME\s*=\s*"courier_facts_v1\.db"\s*;')
        self.assertRegex(source, r"\bVERSION\s*=\s*5\s*;")

    def test_native_probe_stubs_each_forecast_automation_callback(self):
        native = (JAVA / "MainActivity.java").read_text(encoding="utf-8")
        probe = (ROOT / "tests/verify_native.py").read_text(encoding="utf-8")
        scheduler = probe.split('scheduler_stub.write_text("""', 1)[1].split('""")', 1)[0]
        stubs = set(re.findall(r"public\s+static\s+\w+\s+(\w+)\s*\(", scheduler))
        callbacks = set(re.findall(r"ForecastAutomation\.(\w+)\s*\(", native))
        self.assertTrue(callbacks)
        self.assertTrue(callbacks <= stubs, f"Missing native probe stubs: {callbacks - stubs}")

    def test_native_probe_initializes_executor_after_bypassing_activity_constructor(self):
        probe = (ROOT / "tests/NativeStateProbe.java").read_text(encoding="utf-8")
        self.assertRegex(probe, r"executor\.set\(activity,\s*directExecutor\(\)\)")

    def test_m4_workflow_checks_the_current_transfer_candidate(self):
        workflow = (ROOT / ".github/workflows/m4-offline-video-ocr.yml").read_text(encoding="utf-8")
        self.assertIn("name='ru.courier.finance.transfer' versionCode='70' versionName='1.7.56'", workflow)
        self.assertIn("Courier-Finance-Transfer-1.7.56-unsigned.apk", workflow)
        self.assertNotIn("versionCode='61' versionName='1.7.47'", workflow)

    def test_android_upgrade_fixture_uses_current_1_7_53_source_baseline(self):
        workflow = (ROOT / ".github/workflows/ui-audit.yml").read_text(encoding="utf-8")
        smoke = (ROOT / "qa/transfer_upgrade_smoke.py").read_text(encoding="utf-8")
        self.assertIn('prior_sha="$(python3 qa/find_release_baseline.py --commit "$GITHUB_SHA" --version-code 67)"', workflow)
        self.assertIn("versionCode='67' versionName='1.7.53'", workflow)
        self.assertIn("'1.7.53-to-1.7.55': (('1.7.53', 67), ('1.7.55', 69))", smoke)
        self.assertIn("'1.7.53-to-1.7.56': (('1.7.53', 67), ('1.7.56', 70))", smoke)

    def test_m4_screen_off_run_enables_kvm_on_the_candidate_branch(self):
        workflow = (ROOT / ".github/workflows/m4-offline-video-ocr.yml").read_text(encoding="utf-8")
        kvm = workflow.split("- name: Enable KVM group permissions for Android emulator", 1)[1].split(
            "- name: Run offline video OCR probe in Android emulator", 1)[0]
        self.assertIn("github.ref_name == 'feature/offline-adaptive-forecast-1.7.48'", kvm)
