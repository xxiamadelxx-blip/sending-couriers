# Project context

## Active checkout
- Working branch: `feature/live-order-capture`. The latest fetched branch commit before the current screen and forecast-engine draft was `55e750f`; the changes in this checkout are uncommitted.
- Transfer source draft metadata: **1.7.47 / code 61** in `app/build.gradle` and `web/core.mjs`. The remote `feature/live-order-capture` head checked for this work is still `55e750f` / 1.7.44/code 58; the 1.7.47 changes in this checkout are local and uncommitted. Neither value establishes which APK is installed or released.
- The transfer variant keeps package `ru.courier.finance.transfer` and the established release identity. No APK was built for the screen draft.
- See [architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), and [live capture acceptance](LIVE_CAPTURE_ACCEPTANCE.md).

## Screen design review · 2026-12-06
- The owner authorized porting Settings direction 3 and Forecast direction 2 into the app while preserving the SHIFT CONTROL palette and existing interactions. This is a review draft; final visual approval is pending.
- The Home screen keeps the period/date row and five bottom-navigation actions. Its calendar and target icons use orange; Forecast uses a rising graph icon and Settings keeps its gear.
- Settings now follows the reference row layout for the effective date, hourly rate and target pace; the expandable terms, save action, history, theme and feedback controls remain live. Forecast follows the reference order and card hierarchy: compact shift plan and sliders, result and range, video receipt, separate fact cards, period status and two import actions.
- The mobile preview uses temporary browser-only sample data; the owner's stored app data is not used or changed. Current Settings/Forecast screenshots are in `/workspace/sending-couriers-screen-preview-v3/`; the Home screenshot remains in `/workspace/sending-couriers-screen-preview/`. Chromium showed no horizontal overflow, failed asset requests or JavaScript errors at 390×844 and 360×800. The 30-minute increment remains intact.

## Live capture checkpoint
- The working branch adds saved-slot capture, an Android overlay and MediaProjection service, local OCR and recovery. Existing video import remains available. The 1.7.44 source reflects ongoing capture refinements.
- Forecast implementation work adds the `cf-adaptive-1` statistical path, saved model-input slices, immutable forecast snapshots, separate evaluations and current-version prospective-only calibration. Completion-time fitting no longer falls back to accepted/visible times. Details and open evidence are in [forecast engine status](FORECAST_ENGINE.md).
- The model now reports confirmed arrival/completion rates, delivery duration, active-time interarrival, idle/load and weekly trend in the Accuracy view. These are diagnostic only; explicit multi-order share remains unknown unless an import supplies a group ID, and no new correction factor is validated on the available history. Actual online/offline intervals still require import or user confirmation. Android 35 persistence and upgrade checks are open. Treat 1.7.47 as an uncommitted source draft, not an accepted release.
- The latest design work changed the web presentation in `web/app.mjs`, `web/forecast-ui.mjs`, `web/icons.mjs` and `web/style.css`; the forecast-engine changes now also affect `web/forecast*.mjs`, persistence adapters and Android journal mirroring. Existing financial calculations remain independent.
- Real Yandex Pro device acceptance remains open: Android 14/15 consent and overlay flows, real card coverage, an hour-long run, and resource measurements. Browser previews do not prove native capture behavior.
- See [live capture milestones](../MILESTONES.md) and [acceptance gates](LIVE_CAPTURE_ACCEPTANCE.md).

## Historical verification
- Earlier UI, signing and update checks in archived notes apply only to their cited commit and binary. Do not treat them as evidence for a future APK.
- The original signer and authentic prior APK are documented in the [signing runbook](../signing/README.md). Any later transfer APK still needs the in-place Android verification gate.

## Next steps
- Review the 390×844 Settings and Forecast screenshots in chat. After visual approval, continue with any requested adjustments; do not build or deliver an APK until separately requested.
- Local JavaScript/Python regression suites pass. Real-history evidence is still too sparse for model selection. Android 35 compile, SQLite persistence, original-key check and same-signer in-place update remain blocked: this environment lacks SDK/Gradle/adb and the authorized Library did not expose the original signing archive. The remote branch is still 1.7.44/code 58; this local 1.7.47 draft has not been committed or pushed.
- Complete the live capture device and real-card gates before calling that feature accepted.
