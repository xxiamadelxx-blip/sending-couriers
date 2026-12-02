# Residual refactor audit

Scope: baseline `4a4efc0`, active Android/Gradle source sets, dependencies and build paths; tracked web modules, test entry points, generated worker and legacy QA artifacts. Items are not marked closed based on static inspection alone.

| Area | Finding and evidence | Disposition |
|---|---|---|
| APK packaging | `stageCourierAssets` copied an optional synthetic MP4 into the **main** assets used by every variant. Only `M4DeviceProbeActivity`, in the debug source set, reads the MP4. | Moved the fixture to debug assets. Added ZIP-content checks for debug, installable QA and transfer packages. Verify actual APKs in M4 CI. |
| Build dependencies | WorkManager is imported by forecast and video workers; Tess4Android is used by `TesseractOcrEngine`; JUnit is used by parser/model unit tests. Node's default suite needs no repository npm dependencies. | Keep these dependencies. No verified unused dependency in the direct manifest. |
| Tracked legacy QA | `emulator_smoke.py` opens 1.7.8 and 1.7.11; older APKs and one-off QA scripts remain in the tree. Some are referenced by historical reports or only by a standalone harness. | Keep until the historical evidence is archived with explicit links. Do not confuse these APKs with current-source checks. |
| Extra browser tests and launcher assertion | The default `npm test` excludes browser scenarios with hard-coded external Chromium paths. In a separate all-files run, 13 test files could not start Chromium and 1 branding assertion failed: it requires the native overlay to call `setImageResource(R.drawable.approved_mark)`, absent from the source. | Open. Establish a reproducible browser runner before separating obsolete tests from actual regressions. Confirm native launch expectations against the approved design before altering source or test. |
| Existing OCR reversal | The previous attempt to refactor `discardScanReversals` was reverted after repeated parser-test failures. | Deferred pending a causally explained fixture. Keep the known-working parser behavior. |
| Release baseline | The owner installed **1.7.36**. The emulator upgrade gate uses a test-signed 1.7.35 baseline; it does not certify the owner's upgrade to the next version. | Corrected the active context. Pin the real 1.7.36 upgrade baseline and validate the next version with the existing signer before release. |

The active context now points to historical evidence rather than repeating it. Preserve the previous checkpoint in the archive and keep production signing material out of Git.
