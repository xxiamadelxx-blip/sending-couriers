# SHIFT CONTROL UI quality audit

## Scope and build identity

- Branch: `feature/offline-adaptive-forecast-1.7.48`.
- Owner-confirmed installed base: **1.7.53 / versionCode 67**.
- Audit candidate: **1.7.54 / versionCode 68**, application ID `ru.courier.finance.transfer`.
- The audit preserves the current SHIFT CONTROL layout, bottom navigation, calculator logic, stored records, and approved Settings / Forecast colors. The only rendered geometry change is the Settings disclosure action area.
- Browser previews use isolated empty or synthetic test state. They are UI and arithmetic fixtures, not evidence of model accuracy or actual user history.

## Current-source evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Playwright mobile route matrix | PASS | `npm run test:ui`: 4 tests passed. Home, Period, Forecast, Settings, disclosure, and Add Slot were opened using visible controls at 320, 360, 393, 412, and 480 CSS px. No horizontal overflow was found. |
| Accessibility | PASS for checked browser states | Axe serious/critical rules passed on Home empty, Period, Forecast empty, Settings expanded, Add Slot, period help/history/closure, forecast work windows/week/accuracy/history, Settings changelog, and Home export dialog. This is not TalkBack speech verification. |
| Geometry | PASS in browser preview | Settings «Остальные условия» measured at least 48 CSS px at all five widths. The «Настройки» bottom-navigation label remains one line at 320 and 360 px; the plus button remains centered. |
| Focused visual baseline | PASS locally; CI threshold calibrated | `npm run test:ui` compares the Settings disclosure at 360 px against `tests/visual/baselines/settings-disclosure-360.png` using pixelmatch (maximum changed-pixel ratio 2%). The reviewed CI browser capture differed by 1.48% only in text/chevron raster pixels; dimensions, target geometry and styles are checked separately. The baseline image remains unchanged, and the disclosure still opens by touch. |
| Existing JavaScript regressions | PASS | `CHROME_PATH=/usr/bin/chromium npm test`: 355 passed, including existing forecast, constructor, keyboard, navigation, and screen behavior suites. |
| Existing Python regressions | PASS | `python3 -m unittest discover -s tests -v`: 171 passed locally after adding Android WebView action-locator regressions; the CI run before that follow-up passed the prior 167. |
| Android 35 WebView and in-place QA update | PARTIAL; rerun pending | Run [#47941915856](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47941915856) passed browser/code checks, built candidate and source baseline, then stopped because Android flattened button titles with their visible subtitles. The locator accepts this accessible-name form and has four focused regressions. The run did not complete the matrix or QA update state assertion. The same-test-signer update will be QA persistence evidence only. |
| Original-signer update and signed APK | BLOCKED | `python3 build.py --check-signing` reports that the original signing files are absent. No replacement key is generated. The report below does not treat the QA APK as a release. |

## Screen and state matrix

| Surface | Current browser coverage | Current Android coverage | State not yet confirmed on Android 35 |
| --- | --- | --- | --- |
| Home / work rhythm | Empty Home at five widths; orange period icon; labels and navigation Axe checks. Existing runtime suites exercise populated Home and Fact / Constructor behavior with isolated records. | Current-source 1.7.54 startup frames, empty Home, empty History and Add Slot form captured in run #47941915856 before the label-selector stop. | Complete current-source matrix, populated constructor screenshots, large system text, TalkBack speech. |
| Period | Empty Period at five widths; help, history, closure routes and visible close/back controls at 360 px. | Prior matrix captured Period at source `6b7b48e`; current-source run pending. | Current-source calendar picker and populated day expansion. |
| Forecast | Empty Forecast at five widths; work-window controls, week, accuracy, history/import routes and import-quality disclosure at 360 px. Existing `tests/forecast-ui.test.mjs` also operates sliders, theme, history import and reload on isolated records. | Prior matrix captured Forecast at source `6b7b48e`; current-source run pending. | Current-source forecast with populated history; TalkBack and IME behavior after this patch. |
| Settings | Main and expanded state at five widths; 48 px disclosure; changelog dialog and close action at 360 px; Axe checks. | Previous Android matrix exposed the disclosure as a short target; current-source confirmation pending. | Current-source 48 dp native bounds, system theme and vibration/audio switches. |
| Add Slot | Form opens from the Home plus at five widths; visible label/accessibility checks at 360 px. | Prior matrix covered form geometry and input behavior at source `6b7b48e`; current-source run pending. | Full current-source edit/save/cancel path, keyboard and 200% font. |
| Export and help dialogs | Home export and Period help open via actual clicks; close and Escape actions exercised. Settings changelog open/close also exercised. | Current-source screenshots pending. | Android system Back and file-picker round trips. |

## Defects and repairs

See [DEFECTS.md](DEFECTS.md) for reproduction, fix and test mapping. The confirmed repairs extend the Settings disclosure target to 48 px at narrow widths and keep the Settings label on one line at 320 px. Accessible-name corrections ensure screen-reader labels include the visible period or supporting visible text; they do not alter visible copy.

The first current-candidate workflow attempt [#47940297381](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47940297381) stopped before Android because a second candidate commit was mistaken for the prior-release baseline. Run [#47941915856](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47941915856) verified that the 1.7.53/code 67 baseline is selected and built, but exposed title/subtitle flattening in WebView accessibility nodes. The QA action locator is corrected; the next workflow run will verify the native matrix and QA package persistence.

## Screenshots

All screenshots in `evidence/` are reviewed image files, not substituted HTML mockups. Browser screenshots are from the repository's real `web/` routes. They are not Android WebView captures.

- Before: [Settings 360 browser](evidence/before/settings-main-360-browser.png), [Settings 360 Android, prior source](evidence/before/settings-main-360-dark-android.png), [disclosure target at 320 px](evidence/before/settings-touch-target-320-browser.png).
- After: [Home](evidence/after/home-empty-360-browser.png), [Period](evidence/after/period-empty-360-browser.png), [Forecast](evidence/after/forecast-empty-360-browser.png), [Settings](evidence/after/settings-main-360-browser.png), [expanded Settings](evidence/after/settings-details-360-browser.png), [Add Slot](evidence/after/add-slot-360-browser.png), [export dialog](evidence/after/home-export-dialog-360-browser.png), [period help](evidence/after/period-cycle-help-360-browser.png), [changelog](evidence/after/settings-changelog-360-browser.png), and [Settings disclosure at 320 px](evidence/after/settings-touch-target-320-browser.png).
- Android screenshots and XML from the partial current-source run are archived in workflow artifact `ui-audit-4889a7d2528719e69c012ff72783addacc9a20a2`. They show the correct empty Home/history UI, but are not recorded as a full Android pass because the matrix stopped at the stale selector. Full evidence will be copied here only after a successful rerun and image review.

## Tooling and limits

- `@playwright/test`, Axe, pixelmatch, pngjs, Appium and UiAutomator2 are development-only dependencies. Chromium is installed for browser tests.
- This Cloud workspace has no `adb` or local Android SDK. `UI audit` on Android 35 is the Android verification path; direct local WebView interaction is therefore unavailable.
- The Android baseline that existed before this pass is from source `6b7b48e`, so it is evidence for the defect reproduction only. It is not marked as a current-source pass.
- TalkBack speech, accessibility service output, physical-device behavior and the owner-signed 1.7.53 → 1.7.54 update require separate evidence. The signing gate currently blocks the last item and delivery of a production APK.
