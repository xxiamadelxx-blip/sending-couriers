# Architecture

This reflects the source at the current checkpoint; exact verification is in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## Runtime
- **Web (`web/`)**: `index.html` loads `app.mjs`; UI/navigation and storage coordination live in the app layer. `core.mjs` owns financial calculations and the shared pace/reserve rules. `rhythm-simulation.mjs` holds the Home constructor's virtual deltas in memory only. Forecasting, count-model preparation, import/reconciliation, period screens, weather and other UI areas are split into focused modules.
- **Android (`android/src/ru/courier/finance/`)**: `MainActivity` hosts the WebView and `CourierNative` bridge, and handles platform file, export, theme, feedback and weather operations. `CourierDatabase` owns SQLite and fact mirroring. Forecast maintenance uses local WorkManager jobs.
- **Build and checks**: `build.py` packages the app; `.github/workflows/ui-audit.yml` provides Android 35 gates. `preview.mjs` serves the same web files. `forecast-count.mjs` generates `forecast-worker-bundle.js` via `tools/generate_forecast_worker.py`; `npm test` rejects stale bundles.

## Data flow
1. WebView or browser preview loads the same web assets.
2. Android reads serialized state through `CourierNative`; preview uses `localStorage`. JavaScript owns calculations; model fitting can run in a Web Worker.
3. Edits and accepted imports normalize facts, update state and recalculate. Android persists through the bridge; preview saves locally.
4. XLSX, JSON and video imports pass through their parsers and reconciliation before updating facts. Export uses the native file/share bridge.
5. Weather is optional external input. Failures leave saved financial data intact.
6. Home's Fact/Constructor switch is presentation state. Constructor values are current period facts plus in-memory deltas; they never call persistence or the forecast journal. The slider reuses the selected target pace and whole-period order balance.

## Persistence and contracts
- Preview storage: `courier-finance-v1`. Android legacy JSON: SharedPreferences `courier_finance/state`; form drafts and preferences are stored locally.
- SQLite: `courier_facts_v1.db`, schema 5. Unless `m2_sqlite_primary` is explicitly verified and enabled, JSON remains authoritative and SQLite is a mirror. Preserve both stores and migrations.
- `WorkbookReader` reads XLSX offline with size/part/cell bounds; it does not execute formulas, macros or links. `SheetFactNormalizer` maps grounded fields from seven known sheets and rejects ambiguous rows; imports preserve unknowns instead of fabricating facts.
- Bridge name and callbacks are public contracts: `CourierNative`, `window.receiveImport`, `window.receiveForecastImport` and `window.receiveWeather`. Keep calculations in shared JavaScript and Android lifecycle/platform work in Java.
- Financial data stays local. Release updates preserve package `ru.courier.finance.transfer` and the owner signing identity. Private signing files do not belong in Git or public CI.

## Live order capture
- A saved slot opens the Android overlay setting and a fresh MediaProjection consent flow. The non-exported projection foreground service owns one VirtualDisplay and an ImageReader on a worker thread. Android 14+ can select a single app and resize the existing display when its bounds change. The service stops after an hour, on system revocation, or on user request. On screen-off/lock it hides the overlay and detaches the existing capture surface; on unlock it resumes only if the projection is still valid, the session is not expired, and the screen is available. Explicit pause stays paused; revocation retains the recoverable draft and requires renewed consent. This is source behavior, not a current physical-device acceptance.
- A coarse luminance sample detects scene changes. OCR starts after a short settle interval, with one optional second pass on an incomplete card. The buffer retains the latest scene only. Existing offline Tesseract models (Russian and English) and the existing parser are reused. The live path accepts only explicitly labelled timestamps.
- Each recognized change is written atomically to the app's local no-backup directory. The draft has a slot ID and date, structured card fields and state. Captured images, OCR text, projection consent and client contact details are excluded from the journal. A stopped process can recover a draft for review.
- The WebView previews and applies the draft through the existing forecast import and state commit. Order numbers are preferred for deduplication. The live JavaScript import requires a valid order number, timestamps and completed status; missing/uncertain identity or conflicts remain in review for manual correction. Money may remain unknown. Legacy anonymous rows with the same time pair remain review candidates; payout never establishes identity. Captured totals can raise the selected slot's known order count and do not replace higher recorded counts, payments, hours or confirmed work intervals.

## Forecast issue and recovery
The bundled WebView and worker share `web/forecast-count.mjs` as the sole production count engine. `web/forecast.mjs` owns issue timing, fact revisions, nowcasts and error evaluation. The Android bridge appends the journal to the existing immutable SQLite tables while keeping the legacy state fallback and IDs. WorkManager recovers the journal, rather than issuing another forecast. See [the offline forecast evidence and native release gates](OFFLINE_ADAPTIVE_FORECAST.md).
