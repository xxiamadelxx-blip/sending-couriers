# Контракты WebView и данных

Нет обязательного облачного API; [web/app.mjs](../web/app.mjs) собирает UI; [core.mjs](../web/core.mjs) владеет финансами. `CourierNative` — Java bridge (MainActivity), JS callbacks `window.receiveImport`, `window.receiveForecastImport`, `window.receiveWeather`; [native source](../android/src/ru/courier/finance/). [forecast-count](../web/forecast-count.mjs), [forecast-runtime](../web/forecast-runtime.mjs), [forecast import](../web/forecast-import.mjs), [worker](../web/forecast-worker.mjs). Не создавайте второй predictor или второй источник состояния.

[ARCHITECTURE](ARCHITECTURE.md) — точные persistence/bridge границы, [OFFLINE_ADAPTIVE_FORECAST](OFFLINE_ADAPTIVE_FORECAST.md), [LIVE_CAPTURE_ACCEPTANCE](LIVE_CAPTURE_ACCEPTANCE.md). JSON/SQLite migration, workbook import, native event source and backup are separately verified; изменения должны сохранять existing IDs, exact financial facts and unknowns. Optional Weather не получает финансовую информацию.
