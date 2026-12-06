# Offline forecast engine · 1.7.47 source draft

## Audit result

The checked remote head of `feature/live-order-capture` was `55e750f` and its source metadata was 1.7.44/code 58. There is no remote tag for 1.7.47. This checkout now contains an uncommitted 1.7.47/code 61 implementation draft; that does not prove a signed, installed, or released APK.

Before this draft, the Forecast screen called the JavaScript `predict()`/`countForecast()` path (`local-hourly-3`). It used daily totals, reconstructed/confirmed work duration, and confirmed order event times where available. It could not train a time-of-day profile without complete, confirmed exposure and order timestamps. The Android worker separately had a Java `NativeCountModel` and native SQLite snapshots, so it could publish a second model. Saved JavaScript forecasts and evaluations were kept in the app JSON state; the old native worker did not calibrate the JavaScript forecast from those evaluations.

The production screen now obtains forecasts from `web/forecast.mjs` → `web/forecast-count.mjs`, prepared in the forecast worker. The legacy Android worker only evaluates previously published `native-MORNING-*` rows; it no longer creates competing forecasts. Existing native classes and old rows remain for compatibility, but are not the current screen's prediction path. Android mirrors new WebView snapshots, evaluations, and model records append-only into existing SQLite tables. SharedPreferences JSON remains the app-facing state and source of truth; the SQLite mirror has not yet been verified on Android for this source draft.

## Inputs and safeguards

- Daily targets use only prior completed days with confirmed order counts and usable work exposure. Conflicted days are excluded.
- Completion-time candidates require every identified order in a training day to have a confirmed `deliveredMin` inside confirmed `WORK` intervals. Confirmed `acceptedMin` and visible times are retained in separate arrival/visibility bins; they never substitute for completion events. Missing or partial times do not become zeroes or estimated events.
- `WORK` intervals are unioned, so concurrent deliveries do not add duplicate busy minutes. `UNAVAILABLE` time is separate from time on the line. Planned intervals are used only for the target forecast; gaps are not hard-coded as lunch breaks.
- Order counts, order times, and work exposure are model inputs. Price, tips, bonuses, commissions, deductions, and taxes are not.
- The Accuracy view now reports confirmed acceptance and completion rates separately, paired delivery duration, active-time interarrival, idle gaps between occupied periods, unioned busy/load time, and a 7-day versus previous-7-day rate change. These operational summaries are diagnostic only and do not alter the forecast until real backtests demonstrate value.
- Order records can retain an explicit `multiOrderId`. Multi-order share is calculated only from those explicit groups; equal timestamps never merge orders. Current import sources do not reliably populate a group ID, so the measure stays unknown when grouping evidence is absent.
- Model preparation is local JavaScript with no model API or paid dependency. Public weather is a separate app feature and is not an input to order counts.

## Models and selection

`CF_BASELINE_DOW_HOUR` groups confirmed events by weekday and hour, uses the last three comparable dates at 20/30/50 weights, and integrates that rate across planned `WORK` intervals. Sparse samples smooth toward a broader confirmed hour or productivity rate. It does not create missing exposure. Interval candidates use earlier-only walk-forward fits; the weekday-hour lookup takes precedence over a work-window index so a single evening window cannot inherit the first (morning) window's index.

Independent candidates are the recency-weighted daily productivity baseline, comparable-day mean, exponential mean, exposure-hour model, CF weekday/hour model, Poisson exposure-offset model, and a negative-binomial model when the sample supports it. Full-day and complete work-window comparisons are separate. A non-baseline candidate is selected only when it has at least six matched held-out dates and reduces MAE by at least 5%; otherwise the corresponding baseline remains active. Selection and fitting use dates strictly earlier than each held-out date. Scenarios never train the model.

The cache includes the target date because recency changes as the target moves forward. The maximum training window is 90 days, covering the currently reviewed history since 21 August 2026. A future record is never included in an earlier target's fit.

## Forecast history and calibration

- Initial `MORNING` and later `NOWCAST` snapshots are append-only and carry their model version, target date, creation time, training cutoff, forecast band, planned windows, selection, and a compact reference to the model input slice.
- A nowcast is `confirmed orders so far + expected remaining orders`; after the day is complete, no artificial zero-remaining nowcast is issued. Each nowcast is a separate snapshot.
- Day and work-window evaluations are separate append-only records. Fact corrections add a new evaluation revision; the original forecast value is not replaced. Signed error is consistently `fact − forecast` for new records; older conventions stay labelled as legacy.
- Calibration uses only earlier, prospective evaluations from the current `cf-adaptive-1` version with the same forecast kind and scope, and the same weekday. It requires six evaluations, shrinks the observed bias, and clamps the correction to ±2 orders. Legacy model errors and morning/intraday cross-training are excluded.
- The Accuracy section reports saved and walk-forward metrics, including MAE, RMSE, bias, WAPE, range coverage, percentages within 2/3/5 orders, recent 7/30-day MAE, and interval quality. It can export snapshots, model input slices, and evaluations as JSON.

## Available real-history evidence

The previous read-only audit of the owner-provided history found 55 dates with daily totals and 1,248 unique RAW order rows, with no duplicate date/order-ID pairs. Forty daily totals matched their RAW row counts. Only two dates met the strict confirmed-work filter for held-out daily comparison, and no date provided a complete, high-confidence set of confirmed work intervals plus order times for hourly training. The old-style baseline's strict holdout therefore had only two dates (MAE 2); this sample is too small to validate a winner or the requested 2–3 order target. The archive's four historical control points match the supplied values, but their recorded timestamps are not reliable enough to call those forecasts prospective. Archived controls and reconstructed backtests are not presented as live forecasts.

This source draft does not claim that CF or any candidate has improved real-world accuracy. More confirmed work intervals and complete order event histories are needed. Do not fill missing work time with elapsed time between the first and last order, or use synthetic fixtures as an accuracy result.

## Remaining acceptance gaps

- The count model uses confirmed day totals and completion-time exposure for hourly counts. Accepted/visible timestamps remain separate; arrival, duration, interarrival, idle and load metrics are descriptive only, with no evidence yet to justify feeding them back as correction factors. Multi-order share is available only when an import supplies explicit group IDs.
- Actual online/offline time still depends on confirmed imported or manually entered intervals; the app does not collect line-status telemetry. Duration-only plans can use the daily model but cannot claim a weekday/hour forecast, and an intraday forecast needs explicit remaining work windows.
- The strict real-history evidence is too small to validate selection, calibration quality, range coverage, the 28/50+ order cases, or the requested accuracy target. No synthetic test result is counted as accuracy evidence.
- Android persistence is source-implemented but not compiled or exercised on Android 35. Update installation, restart recovery, and preservation of existing training/history remain unverified.

## Verification status

| Gate | Status | Evidence |
| --- | --- | --- |
| JavaScript regression suite | PASS | `npm test`: 334 tests passed after the model-diagnostics and Accuracy-view access changes. |
| Python regression suite | PASS | `python3 -m unittest discover -s tests -v`: 124 tests passed, including SQLite signed-error source contract. |
| Forecast worker bundle | PASS | `python3 tools/generate_forecast_worker.py --check` matches the source modules and `node --check web/forecast-worker-bundle.js` validates the generated classic Worker syntax. |
| Diff hygiene | PASS | `git diff --check` is clean. |
| Real-history model selection | BLOCKED BY INSUFFICIENT EVIDENCE | 55 daily totals and 1,248 unique RAW rows were reviewed, but only two days meet strict confirmed-work criteria and no day has complete hourly completion evidence. The two-day baseline MAE is not enough to compare/promote models. |
| Android 35 compile and SQLite bridge | NOT RUN | This environment has no Android SDK, Gradle or `adb`; the source/Javascript bridge contracts pass, but device persistence is unverified. |
| Original signer and in-place update | BLOCKED | `python3 build.py --check-signing` reports that the original signing files are missing. The authorized Google Drive search found no archive, and this task environment exposes no signer binding. No replacement key was created. |

Android 35 install/update, restart and data-retention checks therefore remain unverified. The remote branch is still 1.7.44/code 58; 1.7.47/code 61 is an uncommitted local source draft. No APK was built.

Until those gates pass, 1.7.47 is a source draft, not an accepted APK or an accuracy claim.
