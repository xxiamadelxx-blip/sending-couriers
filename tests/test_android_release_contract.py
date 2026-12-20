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
        self.assertIn("name='ru.courier.finance.transfer' versionCode='73' versionName='2.0.0-alpha.2'", workflow)
        self.assertIn("Steady-Income-2.0.0-alpha.2-unsigned.apk", workflow)
        self.assertNotIn("versionCode='61' versionName='1.7.47'", workflow)

    def test_android_upgrade_fixture_keeps_all_published_release_pairs(self):
        workflow = (ROOT / ".github/workflows/ui-audit.yml").read_text(encoding="utf-8")
        smoke = (ROOT / "qa/transfer_upgrade_smoke.py").read_text(encoding="utf-8")
        self.assertIn('SOURCE_COMMIT: ${{ github.event.pull_request.head.sha || github.sha }}', workflow)
        self.assertIn('prior_sha=8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac', workflow)
        self.assertIn('git merge-base --is-ancestor', workflow)
        self.assertIn("versionCode='71' versionName='1.7.57'", workflow)
        self.assertIn("'1.7.53-to-1.7.55': (('1.7.53', 67), ('1.7.55', 69))", smoke)
        self.assertIn("'1.7.53-to-2.0.0-alpha.1': (('1.7.53', 67), ('2.0.0-alpha.1', 72))", smoke)
        self.assertIn("'1.7.56-to-2.0.0-alpha.1': (('1.7.56', 70), ('2.0.0-alpha.1', 72))", smoke)
        self.assertIn("'1.7.57-to-2.0.0-alpha.1': (('1.7.57', 71), ('2.0.0-alpha.1', 72))", smoke)
        self.assertIn("'1.7.57-to-2.0.0-alpha.2': (('1.7.57', 71), ('2.0.0-alpha.2', 73))", smoke)

    def test_m4_screen_off_run_enables_kvm_on_the_candidate_branch(self):
        workflow = (ROOT / ".github/workflows/m4-offline-video-ocr.yml").read_text(encoding="utf-8")
        kvm = workflow.split("- name: Enable KVM group permissions for Android emulator", 1)[1].split(
            "- name: Run offline video OCR probe in Android emulator", 1)[0]
        self.assertIn("github.ref_name == 'feature/offline-adaptive-forecast-1.7.48'", kvm)

    def test_legacy_android_qa_does_not_run_on_current_release_pull_requests(self):
        workflow = (ROOT / ".github/workflows/android-qa.yml").read_text(encoding="utf-8")
        trigger_block = workflow.split("on:", 1)[1].split("permissions:", 1)[0]
        self.assertIn("workflow_dispatch:", trigger_block)
        self.assertNotIn("pull_request:", trigger_block)
        self.assertNotIn("push:", trigger_block)
        self.assertIn("Current-source", workflow)

    def test_release_workflow_uses_protected_original_signer_and_never_publishes_unsigned_apk(self):
        workflow = (ROOT / ".github/workflows/android-release.yml").read_text(encoding="utf-8")
        self.assertIn("name: android-production-release", workflow)
        self.assertIn("secrets.STEADY_INCOME_SIGNING_ARCHIVE_B64", workflow)
        self.assertIn("eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1", workflow)
        self.assertIn("--release-pair 1.7.57-to-2.0.0-alpha.1", workflow)
        self.assertIn("--any-original-signed-pair", workflow)
        self.assertIn("needs.build-unsigned.outputs.bootstrap == 'true'", workflow)
        self.assertIn("sha256sum --check", workflow)
        self.assertIn("retention-days: 1", workflow)
        self.assertNotIn("--test-signing", workflow)
        self.assertNotIn("gh release upload", workflow)
        self.assertIn("gh release create", workflow)
        self.assertIn("--verify-tag", workflow)
        self.assertIn("--prerelease", workflow)
        self.assertIn("The approved release job cannot read", workflow)
        self.assertIn("must identify the latest published signed release", workflow)
        self.assertIn("bootstrap is only valid before the first GitHub Release exists", workflow)
        self.assertLess(workflow.index("Install prior release then update offline"),
                        workflow.index("Publish only the verified signed APK"))
        self.assertIn("versionCode must exceed the latest original-signed 1.7.57 baseline (71)", workflow)
        self.assertIn("source_tag does not match the candidate versionName", workflow)
        self.assertIn("require manual dispatch from the repository default branch", workflow.lower())
        self.assertIn("git -C candidate merge-base --is-ancestor", workflow)
        self.assertIn("8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac", workflow)
        self.assertIn("versionCode='71' versionName='1.7.57'", workflow)

    def test_release_workflow_uses_system_chromium_for_node_browser_regressions(self):
        workflow = (ROOT / ".github/workflows/android-release.yml").read_text(encoding="utf-8")
        install = workflow.index("- name: Install npm packages and Playwright Chromium")
        configure = workflow.index("- name: Configure system Chromium for browser regressions")
        regressions = workflow.index("- name: Run JavaScript, Python, and Playwright regression checks", configure)
        config_block = workflow[configure:regressions]
        self.assertLess(install, configure)
        self.assertIn("command -v google-chrome", config_block)
        self.assertIn("CHROME_PATH=%s", config_block)

    def test_release_signer_pins_certificate_and_v2_v3_and_checks_private_permissions(self):
        signer = (ROOT / "tools/sign_transfer_apks.py").read_text(encoding="utf-8")
        self.assertIn("O_NOFOLLOW", signer)
        self.assertIn("info.st_mode & 0o077", signer)
        self.assertIn("CERT_SHA256 = \"eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1\"", signer)
        self.assertIn("APK Signature Scheme v2): true", signer)
        self.assertIn("APK Signature Scheme v3): true", signer)
        self.assertIn("--check-only", signer)
        self.assertIn("shutil.which(\"keytool\")", signer)
        self.assertNotIn("-genkeypair", signer)

    def test_secret_setup_requires_a_reviewed_environment_and_pipes_without_echoing_secret(self):
        setup = (ROOT / "tools/configure_android_release_secret.sh").read_text(encoding="utf-8")
        environment = (ROOT / "tools/configure_android_release_environment.sh").read_text(encoding="utf-8")
        self.assertIn("gh secret set \"$secret_name\" --env \"$environment\"", setup)
        self.assertIn("required_reviewers", setup)
        self.assertIn("base64.b64encode", setup)
        self.assertNotIn("echo \"$SIGNING_ARCHIVE_B64\"", setup)
        self.assertIn("prevent_self_review", environment)
        self.assertIn("deployment-branch-policies", environment)
        self.assertIn("name=main", environment)

    def test_release_version_metadata_is_monotonic_candidate_identity(self):
        gradle = (ROOT / "app/build.gradle").read_text(encoding="utf-8")
        manifest = ET.parse(ANDROID / "AndroidManifest.xml").getroot()
        self.assertIn("applicationId 'ru.courier.finance'", gradle)
        self.assertIn("applicationIdSuffix '.transfer'", gradle)
        self.assertIn('manifest.replaceFirst(/ android:versionCode="\\d+"/', gradle)
        self.assertIn('manifest.replaceFirst(/ android:versionName="[^"]+"/', gradle)
        self.assertIn("versionCode 73", gradle)
        self.assertIn("versionName '2.0.0-alpha.2'", gradle)
        self.assertEqual(manifest.get(NS + "versionCode"), "73")
        self.assertEqual(manifest.get(NS + "versionName"), "2.0.0-alpha.2")
