# Offline adaptive order forecasting — implementation and evidence

## Audit and production ownership

- The simple Forecast screen runs `predict` in the bundled JavaScript count module. The WebView ships these assets locally; it does not fetch models. The same source generates the local Worker bundle. The existing weather feature is independent; weather, payments, tips, tax, bonuses and commission are not model inputs.
- Before this change Android WorkManager also issued independent `native-count-1` morning forecasts. The WebView imported those into the same history, sometimes alongside its own morning forecast. WorkManager now mirrors the existing journal only. Old native forecasts are retained as history. **No new forecast is claimed to run in the background when the application is closed.** Publication happens in the local app; late reconstruction does not become an on-time morning forecast.
- Captured or imported accepted/completed order events reach the same forecast facts and are deduplicated by ID. They do not prove periods of online work. Confirmed work exposure is separate from slot duration, offline windows and account-paid time. Completing a delivery outside confirmed windows does not extend exposure; the day count can still be known, while inconsistent hourly evidence is excluded for training rather than moved into another hour.
- SQLite appends the JS issue/evaluation payload to the existing immutable tables. Existing preference/primary database modes and IDs remain. The full JSON state and existing historical archives remain readable. Restoration is by stable IDs; facts revised after an issue never change that issue's center or range.

## Model rules

- `CF_BASELINE_DOW_HOUR` explicitly implements 20/30/50 weights for the last three comparable observations. The denominator is weighted observed work, not an arithmetic mean of daily rates. It uses weekday-plus-hour, weekday-plus-window, pooled hour, then confirmed aggregate exposure.
- Day total predicts completed orders, not payments. Acceptance and completion counts, time on orders, wait durations, multiorder overlap and weekly productivity are separate diagnostics where the respective evidence exists. They are not promoted to model features without evidence. Two parallel orders count twice; their occupied intervals are unioned and clipped to confirmed working windows.
- Candidate engine: original recency/exposure baseline, CF, comparable-day mean, hourly profile, EWMA, Poisson, negative binomial and capped residual correction. Replacement requires at least six matched held-out predictions and more than 5% improvement. A model without the required evidence is not rated as zero error and is not promoted. Residual calibration starts only after six earlier eligible errors, adds shrinkage, and caps the adjustment. Actual prospective morning evaluations take precedence over a re-created error for the same day. Bulk-imported or later corrected historical revisions do not participate in candidate promotion until the training information is verified as available before the fold.
- Morning and later snapshots are immutable. Nowcast total is confirmed completions plus the remaining estimate when that checkpoint is known. Remaining and total stay separate. A pace adjustment requires confirmed elapsed work and previously issued comparable nowcasts with at least six matched improving held-out evaluations. No adjustment is applied from the first orders or where no validated relationship exists. Day and eligible known work-window evaluations store fact revisions with signed error **actual minus forecast**; previous rows keep their historical convention. The journal export includes full versions and separates prospective, older and retrospective evidence.
- The nominal predictive interval remains 90%; empirical coverage is reported only where evaluation evidence exists. A fitted distribution or a nominal interval is not a guarantee of actual coverage.

## Real-history verification

Benchmark ran privately on an original device backup and the newer non-overlapping recorded November/December import, covering **68 dated records, 66 confirmed daily counts**, Aug 21–Dec 2. Later recording data included 149 paired times over 150 orders but did not confirm work windows; it was not treated as 9-hour days. Two October rows marked confirmed in the backup were disqualified because the canonical record derived counts from a reward ratio and did not verify working hours. One further old row has conflict in its paired time evidence.

| Comparison | Folds | Previous app baseline MAE | CF MAE | Result |
|---|---:|---:|---:|---|
| Strict, unchanged evidence after source adjudication | 0 | — | — | Insufficient confirmed exposure |
| Separate reviewed historical window/count tier | 2 | 3.00 | 2.00 | Not enough folds to promote or claim real precision |

The supplementary tier uses only separately corroborated windows and counts, keeps two dates count-only, and trains before each held-out day. It uses actual, retrospectively known windows rather than pretending to reconstruct pre-shift plan availability. Poisson, NB and the adaptive candidate could not be evaluated on this tier. No private source, paths or adjudication rows go into APKs or Git.

Four recovered original same-morning forecasts were 28→33, 34→29, 37→33 and 33→28 (forecast→fact). Errors were +5, −5, −4 and −5, MAE 4.75; separate from the archived 23-day audit (3.57 vs 3.52) whose hours had mixed evidence, and separate from the new comparison. The target of 2–3 orders is **not established**.

Reproduction: `node qa/offline_forecast_backtest.mjs PRIVATE_BACKUP.json PRIVATE_SOURCE_REVIEW.json PRIVATE_NONOVERLAPPING_IMPORT.json`. The source review is required to exclude money-derived historical counts; no such excluded money values are passed to the model. Compare candidates only where the exact same pre-date history, horizon, work windows and actual count are available.

## Release gates

- Evidence levels are separate: unit arithmetic, mobile Chromium workflow, Android SQLite/WebView, production-signer Android upgrade, and real-data accuracy. Browser and QA-signed Android tests are not proof that the owner's existing installation safely updates or that the actual MAE target has been met.
- A recoverable source record strict enough for validation and an authorized Android environment are still necessary before declaring full acceptance.

### Android 35 fixture run on the QA branch

[Run 47588073922](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47588073922) exercised Android 35: the offline SQLite mirror retained the pre-issued record after process death and device reboot. The WebView catch-up gate failed: the fixture provided a snapshot without the required `reasons` array, which full Web state normalization rejects. The fixture now supplies a schema-valid snapshot; the gate still requires the bundled app to persist one original forecast and one newly issued nowcast. This synthetic probe verifies recovery, not prediction accuracy or a production-signed upgrade. The forecast QA branch does not publish APK artifacts.

[Follow-up run 47590118172](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47590118172) on `c4aea00ec1d091326233ecad55f50226d81e5a2d` passed the actual Android 35 emulator step, including offline process-death and reboot recovery and the bundled WebView catch-up. The app retained exactly one pre-issued morning forecast and persisted one new nowcast for the fixture day. Both APK publishing steps were skipped. This is native functional verification on synthetic data, not a production-signer upgrade or a real-history accuracy result.

## Forecast Lab archive parity (separate from accuracy)

The three-observation 20/30/50 candidate above comes from the Android implementation brief; it is not an exact reproduction of all published Forecast Lab runs. Archived runs under the same v1.0 name used different recency sequences, in some cases even for the same number of observations. Period history, weather commentary and financial decisions are not part of this comparison.

The offline archived-window calculator accepts the analogs and weights explicitly recorded for each window and computes their weighted count mean; the day baseline is the sum of the unrounded windows. It rejects duplicated, future or wrong-weekday analogs and missing weights. A window-level count used as an analog is not evidence that the original shift covered the whole window. This calculator is not yet a replacement for the production prediction path.

Private archive replay reproduced 18/18 window baselines and 9/9 day baselines to the published two decimal places. Ordinary window rounding matched only 14/18 published window centers and the sum of rounded windows matched 5/9 day centers. Those are parity checks against original publications, not a holdout accuracy score. The source spreadsheet stores fixed output values, not the generating formulas. The exact general rules for choosing analogs, rounding/correcting centers and computing published ranges remain unverified; do not infer them from the expected answers. No private runs or output values are shipped or committed. Run locally with `node qa/legacy_forecast_parity.mjs PRIVATE_ARCHIVED_RUNS.json`.

### Android 14 renderer failure and recovery checkpoint

- The exact signed 1.7.45 candidate again upgraded the exact signed 1.7.44 offline, retaining the application UID and original backup bytes. The local Android 14 x86_64 emulator's factory WebView 113 then crashed twice in the renderer; the default WebView client escalated each renderer exit into a process crash. The System UI also reported an ANR in this guest. This is not a forecast error or evidence that other Android devices reproduce it.
- APK-extracted web assets independently opened the real backup in a private local Chromium session with a storage bridge substitute, including a reopen and the accuracy screen: 77 finance entries, 90 historical dates, and all 64 issued forecast values and bounds retained. This is not native upgrade acceptance.
- The follow-up source handles renderer termination by discarding the dead view and rebuilding once from committed state. A second termination does not trigger an automatic loop. Storage, signing, network policy and model formulas are unchanged. The recovery change requires an Android build and native acceptance before delivery.

- Follow-up implementation `b4dbd66ec26ab2ed4cf995fbbf82cc6ee5371542` passed [Android 35 QA and build](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47629231830). The private exact build (1.7.45 code 59, original signer, SHA-256 `5fd039bc9d7ae4abdc30a3b36c8555ee816327bff70b57576985503f5fd8f741`) installed over the earlier test candidate on offline Android 35, preserving its stored backup byte for byte. The renderer exit reached the new handler without an immediate process crash, but no populated forecast screen was observed before the emulator session disconnected. The deliverable remains not approved for release: do not infer native UI acceptance or a real-world precision result from green CI.

### Cold-start contention checkpoint

- Direct offline update from the authentic installed 1.7.44 to the exact signed WebView-recovery 1.7.45 preserved all backup bytes and the Android app UID. The Android 14 software emulator still stalled with an application-not-responding error; disabling GPU compositing in the disposable guest did not recover startup. Android identified a timed-out WorkManager JobService bind while the interface was loading.
- The [Android 35 KVM diagnostic](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47631360212) passed native WebView startup with a synthetic 1.4 MB bridge payload. This isolates payload size as unlikely to be the sole cause; it says nothing about historical accuracy or whether the personal backup opens on the exact signed APK.
- The next code change persists the evaluation work request at the same save/startup points, but delays its execution by 20 seconds to avoid competing with initial WebView rendering. Timezone schedule parsing runs on the existing background executor. The live forecasts and journal commits do not wait for this background maintenance. Video-import-triggered evaluation remains immediate. The prior signed binary does not yet include this change.

- Maintenance-fix build from `9acbbaecd3845fe3a70f18fe4f53b1231ccd07db`, tree `8b80928b9eefd09f71ba893be38c1743692507b8`: [Android 35 QA and build](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47632149866) passed, as did 328 JavaScript tests and 123 Python tests locally. The privately signed APK is 1.7.45 code 59, SHA-256 `c1484ec78063832b0d5cd2623c00dd92961444bd7d08e417415f991bdd3e13ae`, 35,602,706 bytes. It was installed in the offline Android 14 test guest over the previous signed candidate without changing the saved backup bytes. The exact native forecast screen has not yet been accepted. Do not equate transport, compilation, crash handling, or synthetic data with acceptance on the real backup.
