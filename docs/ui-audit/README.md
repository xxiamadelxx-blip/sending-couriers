# SHIFT CONTROL UI quality audit

## Scope and build identity

- Branch: `feature/offline-adaptive-forecast-1.7.48`.
- Owner-confirmed installed base: **1.7.53 / versionCode 67**.
- Audit candidate: **1.7.54 / versionCode 68**, application ID `ru.courier.finance.transfer`.
- The audit preserves the current SHIFT CONTROL layout, bottom navigation, calculator logic, stored records, and approved Settings / Forecast colors. Rendered geometry fixes are limited to the Settings disclosure target and Home constructor controls.
- Browser previews use isolated empty or synthetic test state. They are UI and arithmetic fixtures, not evidence of model accuracy or actual user history.

## Current-source evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Playwright mobile route matrix | PASS | `npm run test:ui`: 4 tests passed. Home, Period, Forecast, Settings, disclosure, and Add Slot were opened using visible controls at 320, 360, 393, 412, and 480 CSS px. No horizontal overflow was found. |
| Accessibility | PASS for checked browser states | Axe serious/critical rules passed on Home empty, Period, Forecast empty, Settings expanded, Add Slot, period help/history/closure, forecast work windows/week/accuracy/history, Settings changelog, and Home export dialog. This is not TalkBack speech verification. |
| Geometry | PASS in browser preview; Android retest pending | Settings «Остальные условия» and all six Home-constructor inputs/steppers meet 48 CSS px at 320, 360, 393, 412 and 480 px. At widths through 440 px the constructor input cards stack, preventing the time field from collapsing. The «Настройки» bottom-navigation label remains one line at 320 and 360 px; the plus button remains centered. |
| Focused visual baseline | PASS locally; CI threshold calibrated | `npm run test:ui` compares the Settings disclosure at 360 px against `tests/visual/baselines/settings-disclosure-360.png` using pixelmatch (maximum changed-pixel ratio 2%). The reviewed CI browser capture differed by 1.48% only in text/chevron raster pixels; dimensions, target geometry and styles are checked separately. The baseline image remains unchanged, and the disclosure still opens by touch. |
| Existing JavaScript regressions | PASS | `CHROME_PATH=/usr/bin/chromium npm test`: 356 passed, including constructor geometry at five widths, Axe on the simulation state, forecast, keyboard, navigation and screen behavior. |
| Existing Python regressions | PASS | `python3 -m unittest discover -s tests -v`: 178 passed, including Android constructor target gating and the below-48dp negative case. |
| Android 35 WebView and in-place QA update | Previous-source UI matrix PASS; updated source pending | Run [#47965747669](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47965747669) on `25d2831` passed the full matrix and independent QA-signed update/retention gate. Its Android constructor screenshot/XML exposed 36×41 dp steppers and 41 dp inputs, which prompted the current 48 dp fix and native assertion. Current-source Android evidence is pending; QA signature and synthetic facts do not prove production-signature upgrade or forecast accuracy. |
| Original-signer update and signed APK | BLOCKED | `python3 build.py --check-signing` reports that the original signing files are absent. No replacement key is generated. The report below does not treat the QA APK as a release. |

## Screen and state matrix

| Surface | Current browser coverage | Current Android coverage | State not yet confirmed on Android 35 |
| --- | --- | --- | --- |
| Home / work rhythm | Empty Home at five widths; orange period icon; labels and navigation Axe checks. Constructor runtime suite exercises real Fact/Constructor switching, virtual values, five viewport widths, reset and persistence isolation; Axe checks simulation state. | Constructor and its virtual values captured in full Android 35 run #47965747669 before the 48 dp fix. Updated Android matrix checks every step button and input height; fresh Android capture pending. | Current-source constructor matrix, large system text on constructor, TalkBack speech. |
| Period | Empty Period at five widths; help, history, closure routes and visible close/back controls at 360 px. | Prior matrix captured Period at source `6b7b48e`; current-source run pending. | Current-source calendar picker and populated day expansion. |
| Forecast | Empty Forecast at five widths; work-window controls, week, accuracy, history/import routes and import-quality disclosure at 360 px. Existing `tests/forecast-ui.test.mjs` also operates sliders, theme, history import and reload on isolated records. | Prior matrix captured Forecast at source `6b7b48e`; current-source run pending. | Current-source forecast with populated history; TalkBack and IME behavior after this patch. |
| Settings | Main and expanded state at five widths; 48 px disclosure; changelog dialog and close action at 360 px; Axe checks. | Previous Android matrix exposed the disclosure as a short target; current-source confirmation pending. | Current-source 48 dp native bounds, system theme and vibration/audio switches. |
| Add Slot | Form opens from the Home plus at five widths; visible label/accessibility checks at 360 px. | Prior matrix covered form geometry and input behavior at source `6b7b48e`; current-source run pending. | Full current-source edit/save/cancel path, keyboard and 200% font. |
| Export and help dialogs | Home export and Period help open via actual clicks; close and Escape actions exercised. Settings changelog open/close also exercised. | Current-source screenshots pending. | Android system Back and file-picker round trips. |

## Defects and repairs

See [DEFECTS.md](DEFECTS.md) for reproduction, fix and test mapping. Confirmed repairs extend the Settings disclosure and Home constructor targets to 48 px at narrow widths, keep the Settings label on one line at 320 px, and stack constructor inputs before the time field becomes too narrow. Accessible-name corrections ensure screen-reader labels include visible content; they do not alter visible copy.

The first current-candidate workflow attempt [#47940297381](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47940297381) stopped before Android because a second candidate commit was mistaken for the prior-release baseline. Run [#47941915856](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47941915856) built the correct 1.7.53/code 67 baseline and exposed flattened WebView action labels. Run [#47944684367](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47944684367) exposed the `010` input helper bug and an export route issue. Run [#47952221170](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47952221170) passed Add Slot replacement and the separate QA-signer update/retention gate, but its exact-text waiter missed the visible combined JSON action label. Run [#47955692686](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47955692686) passed the updated waiter and opened the dialog; a following exact-only action assertion then rejected flattened labels (QA-005). Run [#47961397708](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47961397708) first encountered Maven Central HTTP 429, then attempt 2 reached Android and showed that selected date text after a colon was another unmatched action-label form (QA-006). The locator and geometry check now handle it; a fresh full Android run is required.

## Screenshots

All screenshots in `evidence/` are reviewed image files, not substituted HTML mockups. Browser screenshots are from the repository's real `web/` routes. They are not Android WebView captures.

- Before: [Settings 360 browser](evidence/before/settings-main-360-browser.png), [Settings 360 Android, prior source](evidence/before/settings-main-360-dark-android.png), [disclosure target at 320 px](evidence/before/settings-touch-target-320-browser.png).
- Current Android failure evidence: [slot input screen](evidence/before/slot-orders-default-android35-47944684367.png) with [accessibility XML](evidence/before/slot-orders-default-android35-47944684367.xml), [export dialog screenshot](evidence/before/export-dialog-flattened-android35-47955692686.png) with [XML](evidence/before/export-dialog-flattened-android35-47955692686.xml), and the [Home screenshot](evidence/before/home-360-dark-android35-47961397708.png) with [XML](evidence/before/home-360-dark-android35-47961397708.xml). The latest Home image confirms the selected period and its touch area are visibly present; QA-006 was an exact-label lookup failure.
- Android WebView: [export dialog screenshot](evidence/before/export-dialog-flattened-android35-47952221170.png) and [accessibility XML](evidence/before/export-dialog-flattened-android35-47952221170.xml) show the dialog and the full combined accessible label. [Post-update History screen](evidence/after/transfer-upgrade-history-android35-47952221170.png) and [XML](evidence/after/transfer-upgrade-history-android35-47952221170.xml) show the QA fixture's saved 4-hour / 8-order / 1,200 ₽ slot after updating; [retention JSON](evidence/after/transfer-upgrade-retention-android35-47952221170.json) records the QA-signer result and synthetic journal data.
- After: [Home](evidence/after/home-empty-360-browser.png), [Period](evidence/after/period-empty-360-browser.png), [Forecast](evidence/after/forecast-empty-360-browser.png), [Settings](evidence/after/settings-main-360-browser.png), [expanded Settings](evidence/after/settings-details-360-browser.png), [Add Slot](evidence/after/add-slot-360-browser.png), [export dialog](evidence/after/home-export-dialog-360-browser.png), [period help](evidence/after/period-cycle-help-360-browser.png), [changelog](evidence/after/settings-changelog-360-browser.png), and [Settings disclosure at 320 px](evidence/after/settings-touch-target-320-browser.png).
- Android screenshots and XML from the partial current-source run are archived in workflow artifact `ui-audit-4889a7d2528719e69c012ff72783addacc9a20a2`. They show the correct empty Home/history UI, but are not recorded as a full Android pass because the matrix stopped at the stale selector. Full evidence will be copied here only after a successful rerun and image review.

## Tooling and limits

- `@playwright/test`, Axe, pixelmatch, pngjs, Appium and UiAutomator2 are development-only dependencies. Chromium is installed for browser tests.
- This Cloud workspace has no `adb` or local Android SDK. `UI audit` on Android 35 is the Android verification path; direct local WebView interaction is therefore unavailable.
- The Android baseline that existed before this pass is from source `6b7b48e`, so it is evidence for the defect reproduction only. It is not marked as a current-source pass.
- TalkBack speech, accessibility service output, physical-device behavior and the owner-signed 1.7.53 → 1.7.54 update require separate evidence. The signing gate currently blocks the last item and delivery of a production APK.
