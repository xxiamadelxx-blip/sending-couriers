# Project context

## Canonical line
- Active branch: `refactor/deep-cleanup-20261104-recovered`; draft PR [#19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19) targets `main`. Keep one branch; do not merge before acceptance.
- App identity: **1.7.36 / versionCode 50**, package `ru.courier.finance.transfer`.
- The `discardScanReversals` diagnostic was stopped after three row-count assertion failures on source SHA `0d31ac5efa497c84d3f5aa3666683816e443616e` (run [#46140299547](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46140299547), 60/61 JUnit tests). The added test and source extraction were restored by commit `9a4a525e7031d347554f29b72c0e659484149ff9` to the previously verified `c3479e3` implementation. The JUnit report artifact was uploaded and the reporter remains enabled.

## Product and architecture
- Courier shift and income tracker with history, bonuses, forecast, XLSX/JSON import and export.
- Android Java host opens a local WebView. UI, persistence adapters and calculations are JavaScript ES modules; SQLite and SharedPreferences preserve app data.
- Financial calculations work offline without generative AI, paid APIs or a permanent server. Network access is used for public weather.
- See [README](../README.md) and [ARCHITECTURE](ARCHITECTURE.md).

## Confirmed cleanup state
- Refactors through `countForecast` preserve validation order, saved facts, and active work time versus full-slot duration. `countForecast` now separates history aggregation, model evaluation, confidence/reason shaping and fallback result construction. Its peak CC fell from 39 to 18; aggregate complexity increased by 5.
- `history` moved its existing card markup and event binding into focused helpers; the HTML and handlers matched the parent source.
- At `fb4cacf`, `WorkbookReader.read` was split into package loading, shared strings, relationship parsing, sheet rows and cell values. Limits, parse order, allowed sheets, formula markers and JSON output were retained.
- The workbook change leaves financial formulas, schema, import mapping, UI copy/styles and Android bridge contracts untouched.

## Verification
- At `35da0f8`, npm, Python, code-quality, financial mutation checks (28/28), APK builds, and all six source-built Android 35 gates passed. UI audit evidence: [run #46067506056](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46067506056); Android smoke run: [#46067505944](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46067505944).
- The transfer-upgrade gate uses temporary test signing. CI outputs a test-only APK and unsigned transfer package; no owner-signed production APK or production-key upgrade was tested. `android-qa.yml` uses older APK fixtures and is not current-source evidence.

## Current change
- `VideoImportProcessor.Result.uniqueCandidates()` (CC 86 at `35da0f8`) is split into named collection and reconciliation stages. The M4 parser tests, APK builds and synthetic Android OCR probe passed on exact source SHA `51bf626`; source-built Android 35 UI audit is pending.
- `reconcileWeakOrderOutliers` (CC 47 at `51bf626`) is now split into slot-summary collection, single weak-row reconciliation and repeated time-variant reconciliation. Existing thresholds and deletion conditions remain unchanged. Tests cover both count/total mismatch cases; Crapper reports CC 5. The M4 parser suite, APK builds and emulator OCR probe passed on exact source SHA `d880808`.
- `processFile` (CC 21 at `d880808`) is split into input validation, metadata reading, frame extraction and per-frame OCR. A synthetic Android probe checks that a failed import removes temporary review images. Crapper reports CC 4. M4 parser tests and APK builds passed at `0652e9e`, but the Android OCR probe was skipped because this push workflow conditioned it on PR events or `[android-probe]` commit messages.
- The M4 workflow's exact-SHA emulator probe passed at `c3479e3` in run #46136223655, including failed-import cleanup, facts write/restart, continuous two-slot handling, cross-source reconciliation, offline recovery and reboot checks. The preceding `isOneFrameTimeReversal` refactor reduced Crapper CC 16 to CC 3; local suites on that source SHA passed (`npm test` 281/281, Python 99/99). The later `discardScanReversals` extraction was stopped after three failed diagnostic cycles; the attempt and added row-count test were restored to this known checkpoint because their failure cause could not be established without the assertion details. The M4 workflow's 1-day JUnit report upload remains enabled and was confirmed by artifact upload in #46140299547.


## PASS: `calculate`
- Verified on exact source SHA `2fcd13a9d13a6b1cbb6a02cd90299545f5dac8c3`. `calculate` peak CC fell from 39 to 7; helpers are `periodCounterTotals` 7, `periodMoneyTotal` 1, `periodRateAndRewardTotals` 6, `periodProgress` 8, and `periodSettlement` 15. Aggregate complexity rose by 5 (39 to 44); the calculation phases are separated and no formula or result field changed.
- Exact-SHA JavaScript/model and finance regressions and Python regressions passed. Mutation quality gate passed (`calculateScenario` 28/28 killed, 0 survived, 100%). M4 run [#46157163893](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46157163893) passed parser tests, APK builds and emulator OCR probe. UI audit [#46157169992](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46157169992) passed all six gates: `ui_matrix`, `action_layout`, `field_labels`, `xlsx_import`, `large_font_form`, `transfer_upgrade`. Android QA [#46157169945](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46157169945) passed; it uses older APK fixtures and is not source-SHA evidence. UI transfer upgrade used a temporary test signer; production-signature upgrade was not tested.

## Verification: `calculateFinancialRange`
- Complexity report in UI audit #46157169992 lists `calculateFinancialRange` in `web.core` at CC 32. Existing forecast tests cover completed and incomplete facts, partial-day projection, 7/14-day totals, active versus accounted hours, risk boundaries, and unknowns.
- The refactor separates row collection, hourly-base grouping, scenario shaping, forecast bounds, and risk classification. A regression asserts exact base income across a midweek hourly-rate boundary. The mutation gate now includes `financialRangeHourlyBase` alongside `calculateScenario`. UI audit [#46162157706](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46162157706) completed on 2026-11-28 at PR merge SHA `06e4fa63367155347c912e09f3baeb0fd1bd644c` (head `25b2f3bdaa3566be0b9f3f765a87680b93f4baf7`; GitHub compare reports zero changed files between them). Logs confirm npm 282/282, Python 99/99, both APK builds and six Android 35 gates PASS. Crapper reports CC 12 (previously 32). Mutation gate PASS: `calculateScenario` 28/28, `financialRangeHourlyBase` 9/10 (90%, threshold 85%; surviving mutation `??` to `||` at line 393). Test signer only; production upgrade NOT RUN. M4 [#46162153930](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46162153930) also passed on exact source SHA `25b2f3bdaa3566be0b9f3f765a87680b93f4baf7` (push): parser unit tests, APK builds, and synthetic Android OCR probe including full 33-order and partial imports, two slots, cross-source reconciliation, persisted facts after force-stop, offline work and reboot. Private real-video steps were skipped. The financial-range checkpoint is verified by both source-built workflows.


## Current cleanup: `resolveFinancialDay`
- The latest Crapper report ranks this function at CC 29. Split historical fact/slot resolution and current/future projection into focused internal helpers; keep the existing date comparisons, unknown handling, source priority, legacy-slot exclusion, and 1440-minute limit. No UI, storage schema, or public contract change.
- Add a public `forecastFinances` regression for confirmed history, fallback slots, legacy exclusions, and incomplete order facts. A local isolated Node.js differential harness for the exact extracted old/new functions (stubbed remaining-day forecast) passed 13,824 combinations and two independent expected results. This is not a full repository run. UI audit #46635806348: JS/Python and code-quality PASS; CC 12 (was 29), helper CC 11 and 8, financial mutation thresholds PASS. Android UI still running at inspection. M4 #46635795023: parser tests/builds PASS but Android probe FAIL (exit 1): one Activity launch, two WindowManager relaunches, three distinct workers entered `copy fixture`; one completed and two failed because the same 33 facts were already imported. This confirms a QA Activity lifecycle race; it does not demonstrate a production import failure.
- The previous `discardScanReversals` diagnostic remains blocked; do not restart its three failed cycles without new evidence.

## Current blocker: M4 debug Activity recreation
- Preserve the debug probe session and executor across configuration recreation, reattach the current label to the retained status, shut down only on final destruction. No production source, import assertions or deduplication changed. Android Activity reference checked 2026-12-01: https://developer.android.com/reference/android/app/Activity#onRetainNonConfigurationInstance() (nonconfiguration retention, not process-death persistence).
- Add an emulator regression: change font scale, require session reattachment, require exactly one fixture-copy stage and no failure marker, restore the original scale before restart checks. Original observed failure is RED evidence; new Android regression and full CI NOT RUN until the new workflow executes.
- Cycle 1: fix the lifecycle race, then check M4 and current-source UI audit. An earlier isolated candidate for inferredPlan (CC 30) remains prepared, not applied. Production signing and visual acceptance remain open.

## Next step
- Verify the debug lifecycle fix before closing `resolveFinancialDay`. If PASS, apply and verify the prepared `inferredPlan` refactor. If FAIL, diagnose within the three-cycle limit.
