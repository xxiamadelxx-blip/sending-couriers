# Residual refactor audit

Scope: baseline `4a4efc0`, active Android/Gradle source sets, dependencies and build paths; tracked web modules, test entry points, generated worker and legacy QA artifacts. Items are not marked closed based on static inspection alone.

| Area | Finding and evidence | Disposition |
|---|---|---|
| APK packaging | `stageCourierAssets` copied an optional synthetic MP4 into the **main** assets used by every variant. Only `M4DeviceProbeActivity`, in the debug source set, reads the MP4. | Moved the fixture to debug assets. Added ZIP-content checks for debug, installable QA and transfer packages. [M4 CI](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46935497636) verified all three APK variants and offline OCR on synthetic input. |
| Build dependencies | WorkManager is imported by forecast and video workers; Tess4Android is used by `TesseractOcrEngine`; JUnit is used by parser/model unit tests. Node's default suite needs no repository npm dependencies. | Keep these dependencies. No verified unused dependency in the direct manifest. |
| Tracked legacy QA | `emulator_smoke.py` opens 1.7.8 and 1.7.11; older APKs and one-off QA scripts remain in the tree. Some are referenced by historical reports or only by a standalone harness. | Keep until the historical evidence is archived with explicit links. Do not confuse these APKs with current-source checks. |
| Browser QA provisioning and branding | Thirteen browser scenarios used hard-coded external paths. The old branding test expected a duplicate native overlay which commit `43847f1` intentionally removed. | Browser tests now share one runtime configuration. The Android 12 splash/system mark, web artwork and no-second-overlay assertions run in `npm test`. Runtime/UI findings are below. |
| Existing OCR reversal | The previous attempt to refactor `discardScanReversals` was reverted after repeated parser-test failures. | Deferred pending a causally explained fixture. Keep the known-working parser behavior. |
| Release baseline | The owner installed **1.7.36**. The emulator upgrade gate uses a test-signed 1.7.35 baseline; it does not certify the owner's upgrade to the next version. | Prepared candidate 1.7.37/code 51. CI rebuilds the historical 1.7.36 source with a QA key; original-signer acceptance remains open. |

The active context now points to historical evidence rather than repeating it. Preserve the previous checkpoint in the archive and keep production signing material out of Git.


## Reproducing browser checks

With `playwright-core` installed locally, run `node --test --test-concurrency 3 tests/*.test.mjs` in a temporary checkout. Tests generate screenshots and JSON in `verification/`. Use `PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core` to point to a provisioned Playwright installation, and `CHROME_PATH=/absolute/path/to/chromium` for a preinstalled Chromium binary. Without `CHROME_PATH`, Playwright selects its installed browser. The default `npm test` stays dependency-free.

Verified on Chromium 131: the candidate all-files run reached page-level checks and reported 300 passes and 13 failing browser files, rather than failing to start Chromium. The failures include an out-of-tree weather fixture, outdated selectors, and unmet layout/state assertions. With the same browser runtime and runner, the identical 13 browser files failed on the pre-candidate tree `a466a28`; only the intentional splash assertion differed (299 passes / 14 failures before this batch). These are not new failures from 1.7.37. Do not treat all as stale: check the approved UX before rewriting expectations. No production UI was altered for this batch.
