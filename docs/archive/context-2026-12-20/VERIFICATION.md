> Historical snapshot, not current instructions. Original: [VERIFICATION.md](https://github.com/xxiamadelxx-blip/sending-couriers/blob/014f4851a6645a6cee7a48161895539b1d999294/VERIFICATION.md). Relative links now point to the immutable original revision; body otherwise preserved.

> Исторический журнал проверок разных выпусков. Статусы относятся к указанным в разделах версиям; для текущего состояния см. `docs/PROJECT_CONTEXT.md` и проверки текущего SHA.

## 1.7.52 rhythm constructor · 7 Dec 2026

- Candidate metadata: 1.7.52 / code 66; application ID remains `ru.courier.finance.transfer`.
- `CHROME_PATH=/usr/bin/chromium npm test`: 355/355 passed. This includes zero-based additions: 12 added hours plus 10 actual hours calculate as 22 hours, orders add the same way, and reset returns both additions to zero. `python3 -m unittest discover -s tests -v`: 162/162 passed, including DocumentsUI row selection and launcher-ANR recovery.
- Browser previews at 390 px use local Chromium with external network requests blocked. Inputs are synthetic and validate only UI behavior/layout. Preview files: `verification/rhythm-constructor/`.
- Android 35 run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494) passed the previous WebView constructor flow before controls were changed to zero-based additions. A new Android run is required for this exact source. The prior run also passed field labels, XLSX import, large-font form, and QA-signed 1.7.50→1.7.52 transfer retention; its separate accessibility check failed on the Settings «Остальные условия» target.
- `git diff --check`: rerun after this documentation edit. No production APK built: `python3 build.py --check-signing` reports missing original signing files. The exact archive-name search returned no Google Drive match, private-Library connector search returned no matching Page, and the workspace has no signing secrets or runtime bindings. Original-signed update acceptance remains blocked.

## 1.7.53 rhythm constructor · 7 Dec 2026

- Candidate metadata: 1.7.53 / code 67, upgrading signed 1.7.52 / code 66; application ID remains `ru.courier.finance.transfer`.
- Constructor fields are additions: on first open they display `0:00` and `0`. Example verified in tests: 12 added hours + 10 actual hours = 22 simulated hours; order additions are added to factual orders. Reset clears additions only.
- `CHROME_PATH=/usr/bin/chromium npm test`: 355/355 passed; `python3 -m unittest discover -s tests -v`: 162/162 passed. Chromium captures use synthetic data for UI and arithmetic only.
- Android 35 WebView verification and update retention on the exact candidate are pending. The existing run #47887977494 exercised the prior input behavior.
- No release APK has been built or signed for 1.7.53 in this environment. Original-signer handoff instructions are in `signing/README.md`; production signature and installation over 1.7.52 must be verified before delivery.

## 1.7.52 signed release · 7 Dec 2026

- Signed original-key APK: SHA-256 `98029e347d1bb6f386014350ce021906e4d6c44748634d4fdf67350c71e415d6`; source `064f1ae977214e96ebbb64eb2e8844e97e42d8c8`; unsigned build artifact `16091695586` from run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494).
- The signed 1.7.50→1.7.52 update installed in place on an offline Android 34 guest; installed APK SHA, UID, and saved backup bytes were retained. Delivered privately.
- That run tested the pre-correction constructor behavior. Android 35 also had a separate Settings accessibility failure on «Остальные условия».

## 1.7.51 rhythm constructor · previous candidate

- `CHROME_PATH=/usr/bin/chromium npm test`: 355 JavaScript tests passed. The focused real-browser run checks Fact/Constructor, actual setting target, period calendar and above-target icon accents, slot slider, exact HH:MM and order input, zero bounds, reset, persistence isolation, and actual-fact rebasing. It also checks that only an exactly matched pace uses the neutral status when the integer order difference is zero, and that Forecast and Home card backgrounds resolve to the same surface color.
- `python3 -m unittest discover -s tests -p 'test_*.py' -v`: 159 Python tests passed, including the 1.7.50/code 64 QA baseline → 1.7.51/code 65 upgrade-gate contract.
- Visual preview screenshots use local Chromium at 390 px with external network requests blocked. Their inputs are synthetic and validate only UI behavior/layout.
- `git diff --check`: PASS on the source and documentation diff before the follow-up correction; rerun before commit.
- GitHub M4 run [#47814454263](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47814454263) passed its Android 35 live-capture screen-off/wake step. UI audit [#47814454235](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47814454235) passed source, build and QA-signed transfer retention, then found the Forecast video-import target at 46 dp with 200% text. It was corrected to 48 px. Follow-up [#47822353707](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47822353707) passed the Android screen matrix, XLSX import, large-font form, and QA-signed transfer retention, but failed both accessibility snapshot gates: Forecast Back measured 36 dp and Full slot measured 44 dp. They now use 48 px hitboxes with the same compact icon/track appearance. A new Chromium assertion checks their bounds, and the next Android run will cover these fixes plus the constructor's Fact/simulation/isolation/reset flow. M4 [#47822353689](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47822353689) passed with `OVERLAY_RESUMED_SAME_PROJECTION`.
- Android run [#47865907025](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47865907025) completed on this source version: native WebView matrix, XLSX import, large-font form, and QA-signed transfer upgrade passed; `action_layout` and `field_labels` failed on the Settings theme target and rate label. 1.7.52 corrects those two issues.
- `python3 build.py --check-signing`: BLOCKED because this environment has no production signing archive. No replacement key was created. Original-signed update and production user-data retention are not claimed.

# Подписанная сборка переноса 1.7.15 · 25.10.2026

**KEY PASS / SIGNED APK PASS:** приватный архив с постоянным JKS найден в личной библиотеке, подписи APK v2/v3 проверены. SHA-256 сертификата `eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1` совпадает с установленными 1.7.13/1.7.14; итоговый подписанный 1.7.15/code29 APK SHA-256 `ff490b0167799c7d7d07634631869aecafeb71a51a83ee401fa4ba47ae6711ae`. Исходный код сборки: `c3c50eadc7006fe1e6a7e86f29e1bef952cd55bd`; [полный Android35 CI #40219845972](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/40219845972) SUCCESS, 81 снимок, XLSX импорт дважды PASS, same-temporary-signer обновление 1.7.14→1.7.15 с сохранением данных PASS. Файл в личной библиотеке `/Курьерское приложение/Courier-Finance-Transfer-1.7.15.apk`. **Не распространять архив с ключом.** Тест установки именно подписанной постоянным ключом новой версии поверх прежней на облачном эмуляторе NOT RUN; не называть весь MVP RELEASE PASS без финального TalkBack и независимого аудита всех состояний. Полная матрица [здесь](https://github.com/xxiamadelxx-blip/sending-couriers/blob/014f4851a6645a6cee7a48161895539b1d999294/docs/acceptance/UI_MVP_RELEASE_2026-10-25.md).

---

# Проверка 1.7.3 — ползунки прогноза, 23.10.2026

111/111 unit PASS; slider workflows4/4 и layout4/4 на360/390 в обеих темах. Раздельные14/9, 63/98/35 за неделю, жесты и точный шаг15мин, сохранение дат, NULL/0, отказ записи, неизменность фактов/MORNING/финансов проверены. Независимый итог PASS, открытых P1/P2 нет; собственный UI критика4/4. Доказательства — verification/1.7.3/independent-review.md.

APK1.7.3/code17 собран: подпись v2/v3 и прежний сертификат, alignment, assets и native dex PASS. NativeBridge выполнен на JVM с подменой хранилища. Android runtime/установка обновления NOT VERIFIED. Матрица приёмки: docs/acceptance/SLIDERS_1.7.3.md.

---

# Проверка 1.7.2 — интерфейс, 23.10.2026

109/109 unit PASS; четыре UI-прогона 360/390 × light/dark PASS. Независимый критик интерфейса PASS, открытых P1/P2 нет. Компоновка и сохраняемая неделя 9/14 проверены без изменения финансов и завершённых фактов.

APK 1.7.2/code16: прежняя подпись v2/v3, alignment, совпадение assets и свежего native dex PASS. NativeBridge выполнен на JVM с тестовым хранилищем. Финансовые формулы, модель, импорт, погода и нативные исходники не изменены. Доказательства: `verification/1.7.2/` и `docs/acceptance/UI_1.7.2.md`.

Android runtime и установка обновления на устройстве не проверены, M6 не закрыт. Скриншоты — Chromium и синтетические QA-данные.

---

# Проверка 1.7.0 — прогноз

Функциональная проверка локального прогноза: PASS в проверенном scope. Полный статус ТЗ: PARTIAL (M6 live-network, M7 OCR и Android runtime не приняты).

102/102 unit PASS; независимый Gauntlet PASS для M1–M5/M8; браузер360/390 в обеих темах; сохранность финансов, schema1–6, ручных уточнений и исходных snapshot; JVM NativeBridge/8МБ; APK v2/v3 и прежняя подпись. Доказательства: `verification/1.7.0/` и `docs/acceptance/FORECAST_IMPLEMENTATION.md`. Индивидуальная точность и расход батареи не измерялись.

---

# Android 1.6.1 — проверка 22.10.2026

Результаты свежих проверок расчётов, браузера, compiled NativeBridge и подписанного APK. Android runtime на физическом телефоне не проверялся.

| Критерий | Доказательство |
| --- | --- |
| Приятный цвет 83% | payout-theme-ui: 360/390 × light/dark. Проверены не только CSS, но и реальные пиксели canvas: голубые 57/122/198 днём, 121/182/255 ночью. Цифра 83% использует ту же палитру |
| Тема сверху справа | Кнопка 44×44 в заголовках всех вкладок и формы. Быстрый переход, перезапуск, dropdown, Native contract, перекраска графика, отсутствие горизонтального переполнения |
| Сохранение черновика | Переключение темы сохраняет введённые часы/заказы/0 вознаграждения/чаевые/примечание; в базу слот не добавляется. Enter на кнопке темы в калькуляторе не запускает вычисление и не очищает результат |
| Отказ записи | Тема, иконка, Native и сохранённые данные не меняются; ошибка видна. Прежние проверки формы/правил оплаты тоже PASS |
| Условие 80 часов | Пять новых групп payout-conditions: 63ч/94з → risk, ещё17ч и20з при текущих часах; выплачено9400₽, база22680₽, остаток13280₽ без изменений. 79,99ч ещё не минимум; 80ч/144з — met; 80ч/143з — risk |
| Точность/неизвестность | 80,01ч/144з отображает1,800, но точное условие не выполнено. Пропуски, нулевые часы и legacy-округление не подтверждают выплату. Основной темп берётся из правил периода |
| Диагностика | Markdown содержит минимум80ч, состояние условий, недостающие часы/заказы и условность доплаты; фактические деньги не меняются |
| Модель | unit-results.txt:77/77 PASS, включая все72 прежних группы |
| Регрессии UI | ui8 + premium4 + interaction3 + payment-theme4 + legacy-edit2 + payout-theme5 =26 групп PASS; отдельные результаты JSON в verification/1.6.1 |
| Native/сборка | native-results.json: реальный compiled guard/readback1–5 и отказ commit, IO тестовый. apk-results.json:1.6.1/code13, v2/v3, прежний сертификат, zipalign,0 permissions, assets и свежийDEX побайтово совпадают; все4 native Java исходника не изменены |
| Независимый критик | independent-review.md: отдельный review и повторные проверки |

Новые модельные проверки сначала воспроизвели отсутствие условий в1.6.0 (payout-before.txt:5 FAIL), затем прошли. Первый UI-прогон сравнивал ненормализованный тестовый fixture без времени/полей по умолчанию с нормализованными данными; fixture дополнен, production для этого не менялся. Финальные UI результаты — свежие успешные прогоны.

Премии и почасовой доход остаются оценками, пока условия выплаты не подтверждены; actual reward, удержания, чаевые и отдельные бонусы не выводятся из заказов и не перезаписываются. Двухнедельный календарь, правила оплаты1.6.0, место настройки12недель и автоматические отступы сохранены. Скриншоты только для внутреннего просмотра, в архив исходников не включаются.

## UI-012 200% Android form acceptance · 26.10.2026

PASS on source SHA `417f8780a360238785d3e1555183184aa7a82c72`, [CI #40237133128](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/40237133128), artifact `ui-audit-330c8ab63cd58acf88a91c851296ea924725896c`. Independent native result: 7 fields on 360dp dark/390dp light at font 200%; numeric keyboard + Save visible; new synthetic slot 1h/2 orders/300 ₽ becomes 10h/20 orders/3500 ₽; persisted after force-stop; XLSX 2 imports with 2 distinct orders and no duplicates; temporary test signer upgrade PASS. The owner signing key IS RECOVERED; real owner-signed 1.7.14→1.7.15 Android update and TalkBack are NOT RUN. UI-M2 as a whole remains OPEN.
