# Live order capture milestones

## Forecast engine · 1.7.47 source draft
- Production path now routes the Forecast screen through `web/forecast.mjs` → `web/forecast-count.mjs`; the prior Android worker no longer publishes a competing fresh forecast. Legacy native snapshots remain historical.
- Implemented local candidates (weekday-hour 20/30/50 baseline, comparable-day mean, exponential mean, exposure-hour model, Poisson and negative binomial), bounded walk-forward selection, prospective-only bias calibration, a fact-plus-remaining nowcast, immutable snapshots, separate day/window evaluations, compact diagnostics and journal export.
- The saved JSON state remains the app-facing source of truth; Android mirrors immutable forecast rows transactionally into existing SQLite tables. This journal bridge has not yet been verified by an Android build or device run.
- Arrival, visibility and completion evidence are separated: only confirmed `deliveredMin` events train the completed-order hourly model. Negative SQLite journal errors now persist correctly, and legacy algorithm evaluations are excluded from new-model calibration.
- Local checks: `npm test` 334/334 PASS (including generated classic Worker syntax), Python unittest 124/124 PASS, worker source/bundle check PASS, `git diff --check` PASS.
- Real owner history review: 55 recorded daily totals and 1,248 unique raw order rows were available; only 2 dates pass the strict confirmed-work filter for held-out baseline comparison, and no dates provide complete confirmed hourly completion evidence. Four historical control points match the archive, but their timestamp provenance is not sufficient to call them prospective. No model is promoted based on those controls, and no MAE target claim is made. Raw order or customer data is not stored in this repository.
- Remaining model gaps: operational metrics are diagnostic rather than prediction features; accepted-time arrivals are not a separately validated candidate, and multi-order share is unknown without explicit imported group IDs. Actual line-status intervals are imported or user-confirmed rather than captured as telemetry. Full acceptance status is recorded in [`docs/FORECAST_ENGINE.md`](docs/FORECAST_ENGINE.md).
- Open release gates: Android 35 compile/SQLite/device check NOT RUN (SDK, Gradle and adb unavailable); `python3 build.py --check-signing` BLOCKED because the original signing files are unavailable in the authorized environment; no APK built. Remote branch remains 1.7.44/code 58 while this checkout's 1.7.47/code 61 source changes are uncommitted. Do not mark the model accurate or release accepted until the missing real-data and Android gates pass.

## Current screen review · 2026-12-06
- **Draft for owner review:** Settings follows Juice direction 3 with editable date/rate/target rows, an expandable conditions section, save/history, theme and feedback controls. Forecast follows direction 2 with the plan, estimate, video receipt, fact cards, period status and import actions in the same order, recolored in SHIFT CONTROL graphite, coral and warm yellow. Slider steps remain 30 minutes with numeric entry.
- Home retains the five-action navigation, period/date row and target count; the calendar and target icons are orange. Forecast uses a rising graph icon.
- The mobile preview was captured at 390×844 and 360×800 in Chromium with temporary sample data. No horizontal overflow, failed asset requests or JavaScript errors were observed. On the 360px preview, the plus step changed active time from 9 to 9.5 hours; business step remains 30 minutes. No APK was built. The owner has not yet given final visual approval.
- Deliverables: Home `/workspace/sending-couriers-screen-preview/home-390x844.png`; Settings/Forecast screenshots at both sizes in `/workspace/sending-couriers-screen-preview-v3/`.

| Stage | Status | Evidence or open gate |
| --- | --- | --- |
| Source audit | Complete | Evaluated the M7 projection prototype, existing Russian/English OCR, order parser, state bridge, forecast imports and transfer signing. |
| Saved-slot capture and review | Implemented | Android consent flow, bounded worker, overlay controls, local atomic draft, review and one WebView state commit. Existing video import remains available. |
| Unit regression | Passed | 308 JavaScript tests, 123 Python tests, Android transfer unit tests and two Chromium checks of Home and simulated bridge review. Fixtures include 55 distinct orders at the same time and duplicate reimport. |
| Unsigned Android build | Passed | [GitHub run 47571021602](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47571021602) on `26117be` built the transfer package with API 35. No signing key was generated. |
| Device and real cards | Pending | Requires real previously authorized Yandex Pro fixtures or a signed-in device, Android 14/15 consent and overlay flows, and recordings of count, time, duration, recovery, memory, battery and thermal results. |
| Original signing | Passed | 1.7.39/code 53 from `28b262c` built with the established signer. Android build-tools verified package and certificate against the owner-delivered 1.7.38/code 52. This is not a storage or install-test result. |
| Compact overlay regressions | Passed | 308 JS, 123 Python and 63 Android JVM tests passed on `28b262c`. New collapsed timer stays outside in-app review; end-to-end live cards remain pending. |

Screens with only a continuation and no repeated order identity cannot be safely joined to an earlier card. They must be shown again with the same visible order number or remain in review. Actual overlay behavior, capture availability in Yandex Pro, OCR accuracy, a 60-minute run, and resource measurements require a device and real fixtures. Browser results do not cover those gates.


## Focused OCR regression
- On four visually checked original order frames from two private Yandex Pro recordings, desktop Tesseract 5.5 with the pinned Russian/English models plus the production Java decision logic recovered exact order ID, start and completion in 4/4 cases (0/4 with the former full-frame auto/block passes). The samples were selected for missing fields, not for estimating whole-session accuracy. This is not a real-time capture or import acceptance run.
- Cropped retries keep the production confidence threshold and require a matching date. The last pending frame also uses the focused pass on Stop. The original videos, order IDs and addresses remain private.


## Dark-card fast path
- On the owner-supplied original dark screenshot, both the former desktop full-frame pass and the new inverted crop recovered the visible order number and both timestamps. The crop also recovered the visible total that the full-frame pass missed. Seven alternating desktop runs of the pinned OCR models measured median 0.177 s for the crop vs 0.633 s for the full frame. This measures OCR only, not Android capture latency or missed-frame frequency.
- Tested the polarity classifier on the supplied dark screenshot and five original light frames; the light OCR and video-import paths are unchanged. The new fast path requires a labelled total and the existing confidence/date guards, otherwise it runs the previous path.

### Sparse OCR total on dark cards
- On a second original dark screenshot, Tesseract emitted the left label, OCR noise, and the correct right-column amount in separate text lines. The original amount heuristic also excluded the row because it sat near the top of the crop. The sparse branch now matches the visible «Итого» row by OCR coordinates; the exact amount, order number and both timestamps were recovered on that screenshot. No private image or raw OCR is committed.
- This is a desktop OCR and production parser reproduction. The prior full-frame fallback recovered the number and times on this screenshot, so it does not establish why Android did not increment the live counter. Same-date and confidence gates, full-frame fallback and video import are unchanged.

### Live capture reliability batch (unreleased)
- Separate captured-frame ingestion and OCR with a three-frame waiting queue, acknowledge only verified writes, and drain before final review. Added a strictly row-anchored live amount and a last sparse retry for plausible light cards with incomplete detail. The video importer is unchanged.
- See [release scenarios and evidence](docs/LIVE_CAPTURE_ACCEPTANCE.md). Native live capture and in-place update are still open; do not treat a sample replay or unsigned build as acceptance.
