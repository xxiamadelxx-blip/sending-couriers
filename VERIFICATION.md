# Verification

## 2.0.0-alpha.2 / code 73

Source `5da2831066c8ad4ea24a194b9ca96573dcdde149` on `codex/steady-income-alpha2`. Full CI also ran the browser, JS and Python suites on that SHA.

| Check | Result | Scope |
|---|---|---|
| `CHROME_PATH=/usr/bin/chromium npm test` | PASS 362/362 | Finance, backups, capture, forecast, worker parity and UI source contracts. |
| `python3 -m unittest discover -s tests -v` | PASS 185/185 | QA and release contracts. |
| `npm run test:ui` | PASS 18/18 | Chromium, existing screen matrix, five constructor widths (320/360/393/412/480), Axe with no serious or critical findings in the new scenarios. |
| Android 35 and Gradle transfer unit tests | PASS | [Run 51862416163](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/51862416163), [audit evidence](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/51862416163/artifacts/17880662960). Native matrix, action layout, field labels, XLSX, large text and QA upgrade all passed. |
| QA upgrade 71 → 73 | PASS | Synthetic 1.7.57 fixture retained settings, one slot, 390-minute plan and original forecast journal under a shared test signer. Production certificate and owner device update remain untested. |

[Unsigned transfer APK archive](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/51862416163/artifacts/17880951001) contains `courier-transfer-unsigned.apk`, SHA-256 `4678cebe12ec2e8882532d6fb56a554c6bada98f7f197c7166b4d33335f13136` (APK only). Verified manifest package `ru.courier.finance.transfer`, code 73, version 2.0.0-alpha.2, archive CRC and all 36 bundled web files against source. Signature absent as expected. No production release.

Reviewed [Android 35 captures](docs/ui-audit/alpha2/android-35.png) and browser captures at 320 and 393 px in light and dark themes. Data in screenshots and UI tests is synthetic. The scenario and Reset preserve the full saved state, including financial facts and forecast data. The test covering a closed period distinguishes its recorded adjustment from any projected payout. [Screenshots](docs/ui-audit/alpha2).

## Documentation baseline

Baseline `014f4851a6645a6cee7a48161895539b1d999294` (main, 2026-12-20). GitHub tree enumerated: 501 entries, non-truncated; retrieved 354 text files including 88 initial documentation/config files, each returned blob SHA matched inventory. Local reconstruction excludes binaries and submodules; this is a repository-wide text inventory and targeted review, not exhaustive line-by-line certification of every source or native behavior. No confidential signing archive or private dataset accessed.

| Check | Result | Scope |
|---|---|---|
| `python3 -m unittest discover -s tests -v` | PASS 185/185 | Local source snapshot Python contract/QA tests. |
| `python3 tools/generate_forecast_worker.py --check` | PASS | Generated worker unchanged. |
| `node --test tests/live-capture.test.mjs tests/offline-adaptive-forecast.test.mjs tests/forecast-import.test.mjs tests/slot-resume.test.mjs tests/slot-work.test.mjs tests/rhythm-constructor.test.mjs tests/preferences.test.mjs tests/forecast-finance-mutation.test.mjs tests/forecast-duration.test.mjs tests/duration-pointer.test.mjs` | PASS 77/77 | Targeted JS regression; synthetic fixture, no real-history accuracy claim. |
| `CHROME_PATH=/usr/bin/chromium npm test` | FAIL 355/359 | Four failures attributable to missing Chromium executable, @axe-core/playwright and two binary brand asset checks in text-only snapshot; not classified as product regressions. |
| `npm ci --ignore-scripts --offline` | BLOCKED | No cached appium-uiautomator2-driver 10.7.0 package; no unreviewed download/install. |
| Full Playwright / Android emulator / release signing | NOT RUN locally | Missing full checkout/tooling; no new publication. |
| GitHub #48160499431 | Historical unsigned gate SUCCESS | Tagged alpha source tested via corrected main workflow; production signing cancelled before steps. Not evidence of this docs branch or physical Android. |

All 354 locally reconstructed original text blobs also matched Git blob hashes. After applying documentation changes, reran Python 185/185, targeted JS 77/77 and worker freshness PASS. Checked new active Markdown relative link destinations against repository tree: zero missing (historical snapshot links reference original commit). Current review changes only Markdown; full previous release verification history is preserved in [archive](docs/archive/context-2026-12-20/VERIFICATION.md). Compare branch against base and check links, preserved signer rules, no code or version edits. Do not infer native/UI PASS from local contract tests.
