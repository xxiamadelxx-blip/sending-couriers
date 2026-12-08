# Changes

## 1.7.56 · настройки премии за 12 недель (кандидат для подписи Аделью)
- Добавлен выключатель подсчёта премии за 12 недель. В выключенном состоянии накопление не рассчитывается, эта премия исключена из выплаты, а независимая премия за темп продолжает работать.
- Добавлен выбор даты начала нового 84-дневного отсчёта. Баланс, привязанный к прежней дате, очищается только из настройки цикла; фактические слоты, доходы и закрытия периодов остаются неизменными. Старые резервные копии без нового параметра сохраняют текущий выбор выключателя.
- Кандидат поднят с 1.7.55/code69 до **1.7.56/code70**; transfer `applicationId`, схема SQLite и ключи настроек не изменены. Адель подписывает и выпускает APK; данный коммит не утверждает наличие производственной подписи.
- Проверка 1.7.56: 359 JavaScript, 179 Python и 10 Playwright тестов пройдены. Playwright интерактивно выключает подсчёт, задаёт новую дату, снова включает его, сверяет сохранность записей и проверяет ширины 320–480 px; Axe не находит серьёзных/критических проблем в проверенных состояниях. Android 35 результат ожидает CI на текущем SHA.

## 1.7.55 · UI-аудит SHIFT CONTROL (кандидат для подписи Аделью)
- Новая клавиатурная ссылка «Перейти к содержимому» появляется при первом Tab и переводит фокус на основной экран. Это исправляет обнаруженный Playwright дефект доступности; обычное мобильное оформление не меняется. Скриншоты до/после и регрессия сохранены в `docs/ui-audit/evidence/`.
- Android QA проверка сохранения длительности больше не полагается на фиксированное число нажатий: она сверяется с видимым значением и меняет план шагами по 30 минут. Исправлен сценарий, который ломался при другом исходном плане.
- Кандидат поднят до 1.7.55 / code 69 поверх подтверждённого установленного 1.7.53 / code 67. Сохраняются transfer `applicationId`, существующий UI и данные. Владелец поручил Адели подпись и выпуск; этот прогон не подписывает APK.
- Исходный коммит `5b90099becaecab033058619b89cc4e722bc5dc4`. Локально прошли Playwright (9 тестов), JavaScript (357) и Python (179). Android 35 run [#48016239276](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/48016239276) прошёл все шесть UI/upgrade-гейтов, включая QA-сверку переноса состояния 1.7.53→1.7.55. Для Адели опубликован приватный unsigned transfer artifact [16150183569](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/48016239276/artifacts/16150183569). Он не подписан производственным ключом; QA-состояние и тестовые данные не доказывают совместимость производственной подписи или точность прогноза.

## 1.7.54 · UI-аудит SHIFT CONTROL (кандидат)
- Исправлена цель нажатия «Остальные условия»: на экранах шириной до 380 px она была высотой 32 px; теперь минимальная высота составляет 48 px. На ширине 320 px подпись «Настройки» нижней панели больше не переносится. Цвета, позиции и внешний вид панели сохранены.
- Исправлены элементы конструктора: кнопки шагов и поля ввода теперь не меньше 48 px по высоте и ширине для кнопок. До 440 px карточки часов и заказов складываются в одну колонку, чтобы поле времени не сжималось. Проверки покрывают 320, 360, 393, 412 и 480 CSS px.
- Уточнены accessible names периода, экспорта и истории: имя кнопки включает её видимый текст и выбранный период. Видимое оформление не меняется.
- Добавлены Playwright/Axe проверки основных экранов и вложенных состояний на ширинах 320, 360, 393, 412 и 480 px, pixelmatch baseline Settings, скриншоты до/после и постоянный проектный скилл UI-аудита.
- Версия поднята до 1.7.54 / code 68 относительно подтверждённой владельцем установленной 1.7.53 / code 67. Android 35 QA update workflow использует код предыдущей версии из исходника перед правкой и QA-подпись; он не доказывает обновление с производственной подписью.
- На source SHA `fa95895bc68df95033f04eabf394f61f026af993` Android 35 run [#47986154849](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47986154849) прошёл все шесть native-гейтов, включая QA-signed update/retention. Просмотр свежих screenshot/XML подтвердил для будущего слота кнопки не меньше 48×49 dp и slider высотой 49 dp. Доказательства сохранены в `docs/ui-audit/evidence/after/`. Локально прошли 356 JavaScript, 179 Python и 4 Playwright теста. M4 не запускался; рабочая ветка исключена из его push-триггера, ручной `workflow_dispatch` сохранён. Тестовые записи не подтверждают точность модели. Оригинальный signer отсутствует (`python3 build.py --check-signing`), поэтому APK 1.7.54 пока не подписан и не готов к установке поверх релиза.

## 1.7.53 · Подписанный выпуск
- Текущая установленная версия владельца: 1.7.53 / code 67. Точный исходный SHA `6b7b48e9d62b231c74653f622563dcefb4659d15`; Android UI run [#47913953834](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47913953834), unsigned artifact `16101512394`.
- Подлинный сертификат, package, versionCode, 16 KiB alignment и упакованные Web-ресурсы проверены. SHA-256 подписанного APK: `f58fa614391434bdb81766b0bb171b4864bb35fe4765bca11315cbbb13a2b4bc`.
- Подписанное обновление 1.7.52 → 1.7.53 прошло на автономном Android 34 с сохранением SHA установленного APK, UID и байтов резервной копии до первого запуска. APK был передан владельцу.
- Конструктор начинается с нулевых добавок часов и заказов; симулированный итог равен фактическому значению периода плюс добавка. Остальные детали см. в [`docs/acceptance/RHYTHM_CONSTRUCTOR_1.7.53.md`](docs/acceptance/RHYTHM_CONSTRUCTOR_1.7.53.md).

## 1.7.52 · Предыдущий подписанный выпуск

- Включает согласованные экраны, переключатель «Факт / Конструктор», оранжевые календарь и цель. В выпущенной версии поля конструктора начинались с фактических сумм; последующая правка 1.7.53 переводит поля на ввод добавок от нуля.
- Подлинный APK 1.7.52/code 66 подписан исходным сертификатом; SHA-256 `98029e347d1bb6f386014350ce021906e4d6c44748634d4fdf67350c71e415d6`. Подписанное обновление 1.7.50→1.7.52 прошло с сохранением UID и байтов резервной копии на Android 34. Подробности в `docs/PROJECT_CONTEXT.md`.

## 1.7.51 · Предыдущий исходный кандидат
- Реализация конструктора и оранжевых календаря/значка цели; до исправлений 1.7.52 кнопка темы Настроек была 36 dp, а поле ставки называлось «Ставка».
- QA-прогон #47865907025 и его фактические результаты указаны выше; 1.7.51 не выдавался как подписанный релиз.

## 1.7.48 · Offline forecast and capture maintenance (candidate)
- Refines Settings and Forecast after the owner said the first render missed the references: shared SHIFT CONTROL graphite surfaces, compact rows and switches, circular step buttons, and a non-overlapping forecast range. Removed screen-local background overrides so cards use the same theme tokens as Home and Period. The forecast always shows the video-import summary (with an explicit empty-history state) and the period-mode badge, including the actual remaining or excess order count. Keeps the five-action bottom navigation, saved hours, 30-minute slider steps, Home period row, and orange calendar/target icons. Browser screenshots use synthetic fixtures for appearance only; no APK was built.
- Verifies the production forecast route in mobile Chromium: the visible screen calls the local count model, and the linked diagnostics show model version, saved forecast evaluations, walk-forward metrics, and JSON export. Synthetic route checks do not prove accuracy on real shifts.
- Candidate source is based on the exact signed 1.7.47/code 61 production tree and retains the existing applicationId; versionCode is 62.
- On Home, the target icon now shares the orange Shift Control accent with the period calendar. Forecast and Settings keep the orange selected state in bottom navigation.
- Android 35 UI audit [#47719331173](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47719331173) passed the offline forecast, UI/layout/accessibility, XLSX import, large-font form, and QA-signed 1.7.47→1.7.48 retention gates. The synthetic slot, preferences, immutable forecast snapshot/evaluation, and 6.5-hour plan survived that test update. This did not verify the production certificate or real-history accuracy.
- M4 Android 35 run [#47727448526](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47727448526) passed on the final branch SHA and reported `OVERLAY_RESUMED_SAME_PROJECTION` after screen-off/wake.
- Focused forecast audit [#47727611908](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47727611908) passed on final app source `c683d63`: offline forecast UI, QA-signed update retention, and quality checks. It confirms functional flow and test-state retention, not real-history accuracy or production-signature acceptance.
- Fixes CF recency weighting when a date has multiple confirmed exposure blocks in the same hour: bins are grouped by distinct date before choosing the 20/30/50 observations. The competing hourly model also requires three distinct dates in a target hour. `hourly-count-7` / `local-hourly-7` invalidate stale model fits without deleting saved facts or issued forecasts. Regression tests reproduced both defects before the fixes.
- The first rerun hit a Quickstep launcher ANR during JSON import. The completed rerun [#47719331173](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47719331173) passed all Android 35 UI gates in 49m40s, including `large_font_form` after it began seeding its own records. These checks do not prove forecast accuracy or original-signer update.
- Makes the existing `CF_BASELINE_DOW_HOUR` model the production reference when prospective validation is insufficient; promotes another candidate only after six matched as-of folds and at least 5% lower MAE. Walk-forward selection now covers all eligible records in the 90-record history window instead of only the latest 42. Bumps forecast/cache versions while retaining saved forecast journal entries. Real-history accuracy remains unestablished.
- Preserves the 1.7.46 slot-duration preference and screen-lock capture lifecycle fixes.
- Corrects the Android QA helper so it can locate overlay permission in the Settings text row and verifies app-ops state without bypassing the UI. Android 35 screen-off/wake is now verified by M4 run #47727448526; a physical-device test remains unperformed.
- Updates the host-side NativeBridge probe to stub the current delayed forecast-maintenance callback; the first CI run had compiled the APK but stopped at this stale test double before emulator UI checks.
- Gives the host-side NativeBridge probe a synchronous test executor after its `Unsafe` activity allocation. The second CI attempt reached the real bridge but failed because Android constructor-initialized executor state is absent in that host probe; this still did not reach the emulator.
- Corrects the M4 metadata guard to inspect 1.7.48/code 62 instead of 1.7.47/code 61. The failed run also hit an Android 35 emulator boot timeout before the live-capture screen-off script started.
- Makes the next QA update fixture build exact 1.7.47/code 61 source under the same test-only signer and disables network before the UI matrix. This is a source/data compatibility probe, not proof of the original signer, production upgrade, or forecast accuracy.
- Enables the M4 workflow's KVM permission setup on the 1.7.48 feature branch; adds a regression test for the step condition. The previous #47688392642 run skipped KVM and is not accepted as a live-capture lifecycle pass. The local Python regression suite now passes 130 tests.
- Fixes Android 15 overlay permission setup in the M4 QA flow: the prior run booted successfully with KVM but tapped the generic Settings heading rather than the app row, stopping before capture consent and screen-off. The flow now enters the app-specific permission and verifies app-ops only after a normal Settings interaction; Python suite passes 131 tests.
- Records the next Android 35 result: M4 run #47690172207 showed a Quickstep ANR before capture consent, so it did not verify overlay or screen-off behavior. The QA probe now waits only through the system launcher's exact “Wait” action. Adds an Android WebView UI flow that imports three explicitly synthetic confirmed days with networking disabled and requires a numeric forecast; the result is labeled functional-only with accuracy unevaluated. `npm test` passes 330 tests and the Python suite passes 132.
- M4 run #47692255328 reached Android 35 but failed on Overlay Settings navigation before projection consent; the screen-off test did not run. The QA helper now recognizes the clickable per-app Overlay row and a specifically labelled switch when Android exposes additional switches. The same-signer upgrade smoke also imports a clearly synthetic original forecast and evaluation, then compares them before and after the update along with sound, haptics, theme, and slot facts. This checks QA-package persistence only, not real forecast accuracy or the original production signature. The local suite now passes 330 JavaScript and 134 Python tests; Android reruns are pending.
- Android 35 M4 run #47693691239 showed that the app-list row is a non-clickable text node and the helper incorrectly treated the ElementTree node as false; it never reached consent. Commit `31ec0e3` returns the app row explicitly and taps its center. The #47694384004 emulator run and #47694384009 UI audit are pending. Python suite: 135 tests; JavaScript suite: 330 tests. No production signature, update, accuracy, or screen-lock result is claimed yet.
- Android 35 M4 run #47694384004 entered the per-app Overlay Settings page, then failed because `wait_for` treated an Android XML leaf node as false. It did not reach MediaProjection consent or screen-off. The wait helper now accepts non-`None`/non-`False` XML nodes, and a regression test covers the behavior. The focused M4 suite passes 9 tests; full suites pass 330 JavaScript and 136 Python tests. A new Android run is required. UI audit #47694384009 remains in progress.
- Android 35 M4 run #47695558496 passed the overlay permission flow and screen-off/wake lifecycle. The log verifies `LIVE CAPTURE OVERLAY PERMISSION VERIFIED IN SETTINGS` and `OVERLAY_RESUMED_SAME_PROJECTION`; the same capture session and slot remained in the local journal. UI audit #47695558544 is still running the offline forecast and QA-signed transfer data-retention checks. No production signature, authentic update, or real-history accuracy is claimed.
- Adele's production-signed 1.7.48/code 62 control APK predates the model correction in the current branch. This Cloud checkout has no private signing archive or Android SDK/adb; the model correction and approved secondary-screen refinements are not included in that signed APK and original-signer install acceptance has not run.
- UI audit #47695558544 passed the QA-signed data-retention pair but stopped before numeric forecast because the long Forecast page required more than the helper's six swipes. Raised its scroll limit to 16 with a regression that reaches the target on swipe 8; an Android rerun is required before marking the screen check passed.
- M4 run [#47703448925](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47703448925) passed the Android 35 screen-off/wake check on source `444a2a5`; it validates capture lifecycle only, not the forecast UI or model accuracy.
- M4 run [#47704183120](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47704183120) repeated and passed the screen-off/wake lifecycle on source `906820f`.
- UI audit [#47704183110](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47704183110) passed model/finance regressions and the full Python suite, but Android UI checks failed before the offline forecast scenario: Android DocumentsUI did not return to the expected import-preview node during the empty-history setup; the transfer smoke also lost a tap under a launcher dialog. Neither failure is counted as a forecast UI or update acceptance pass.
- UI audit [#47705714138](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47705714138) passed source/model regressions, all 137 then-current Python tests, Android APK builds and the QA-signer transfer data-retention smoke. Its Android UI matrix reached the forecast page, changed active hours to 6.5 and recovered that value after process restart, but used an obsolete direct route to “История и импорт”; that action now lives behind “Точность прогноза”. The failure is a test-navigation defect and does not count as a forecast calculation result. The QA runner now supports a focused `forecast` mode that tests the offline UI plus selected-duration and journal retention across the QA-signed update.

## 1.7.45 · Офлайн-прогноз (кандидат)
- Прогноз заказов и журнал ошибок работают локально. Прежние записи остаются в базе.
- Неизвестные часы остаются неизвестными; мультизаказы не удваивают рабочие минуты.
- CF 20/30/50 проверяется как кандидат; полного совпадения со старыми выпусками ChatGPT нет.

## 1.7.44 · Надёжнее захват заказов
- Захват продолжает принимать кадры, пока распознаётся предыдущий; при остановке обрабатывает очередь до экрана проверки.
- Номер заказа и оба времени достаточны для подтверждения. Сумма необязательна, берётся только из строки «Итого» и не блокирует захват при расхождении.
- Мультизаказы с разными номерами сохраняются отдельно, даже при совпадающем времени; минуты пересечений в прогнозе по-прежнему не складываются дважды.

## 1.7.43 · Тёмные карточки Яндекс Про
- При тёмном фоне сначала читаем только блок суммы и деталей: переводим белый текст в чёрный и распознаём разреженные строки. При неполном результате остаются прежние проходы. Светлые карточки и видеоимпорт не изменены.

## 1.7.42 · Постоянный индикатор сохранения
- Таймер показывает зелёную галочку и число сохранённых полных карточек до остановки захвата. Движение экрана больше не сбрасывает индикатор.
- Счётчик меняется только после подтверждения записи на диск. Повторы не добавляют заказ.

## 1.7.41 · Подтверждение захвата
- При первом успешном сохранении полного заказа зелёная галочка на таймере появляется на 1,7 секунды. Повторный кадр, неполная карточка и ошибка сохранения не показывают подтверждение.

## 1.7.40 · Live capture OCR
- При неполном чтении карточки повторно читаем увеличенные детали того же кадра без отложенной очереди. Номер проверяется даже при наличии суммы и обоих времён.
- Порог подтверждения не снижен. Если уверенные считывания противоречат друг другу, повторное чтение не заменяет исходный результат.

## 1.7.39 · Live capture
- Плавающий таймер вместо панели: перетаскивание, пауза и «Стоп» по тапу. Импорт подтверждается только в Shift Control.
- Added a saved-slot capture entry, floating session controls, local card OCR and recovery with a review step.
- Added per-slot capture provenance and conservative order deduplication while retaining existing video import.
- Added unsigned Android build and test support without provisioning a signing key. Android compilation and unit regressions passed on `26117be`. Real-device acceptance and original signing are pending.
