"""Pin public source contracts to released 1.7.36 (9e8e9e6)."""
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
            "writeForecastJournal": ("boolean", ("String", "String", "String")),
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

    def test_forecast_journal_accepts_signed_error_and_marks_legacy_sign(self):
        source = (JAVA / "AutonomousForecastStore.java").read_text(encoding="utf-8")
        self.assertIn('putOptionalSignedInteger(row,item,"signedError","signed_error")', source)
        helper = re.search(r"private static void putOptionalSignedInteger\(.*?\n    }", source, re.S)
        self.assertIsNotNone(helper)
        self.assertIn("Math.abs((long)value)>1_000_000", helper.group(0))
        self.assertIn('evidence.put("errorConvention", "forecast-minus-fact-legacy")', source)
