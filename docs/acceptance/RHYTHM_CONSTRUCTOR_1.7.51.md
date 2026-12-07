# Home rhythm constructor · 1.7.51

## Scope

Add an offline scenario builder inside the existing Home rhythm card. It must leave the Fact view, other screens, bottom navigation, actual entries, money, forecast journal, and exported actual data unchanged.

## Acceptance evidence

| Criterion | Result |
| --- | --- |
| Fact / Constructor switch remains inside Home's existing card | Pass in Chromium; five bottom actions remain |
| First scenario values come from the selected period's actual hours and orders | Pass; empty period is explicitly 0/0 and incomplete facts remain disabled/unknown |
| Target pace comes from effective period settings | Pass; browser test uses a saved 2.1 setting, math tests exercise configurable targets |
| Hours change in 30-minute steps and allow exact manual entry | Pass; 10:20 and seconds formatting covered |
| Orders change in one-order steps, allow direct entry, and never go negative | Pass |
| Live pace, target percentage, order surplus/deficit, time reserve/overrun, factual pace difference, and extra-order need | Pass in pure math and browser checks |
| Neutral state is used only at the exact configured tempo, including fractional hours with zero whole-order surplus | Pass in unit and Chromium UI checks |
| Future-slot orders use the entire current period's accumulated order balance | Pass; checked at multiple selected slot lengths |
| No-order time is limited by the slot length and accumulated target-pace time balance | Pass |
| New facts rebase the virtual scenario and keep the user's delta; switching period resets it | Pass in state unit tests and browser flow |
| Simulation leaves entries, settings, forecast journal, and closures unchanged | Pass in browser storage comparison |
| Calendar and above-target goal icons are visibly orange | Pass; browser checks compare both drawn SVGs to the selected SHIFT CONTROL accent |
| Home/Forecast card palette | Home rhythm and primary Forecast surfaces resolve to the same `--surface` token (`#171e23` in dark theme); page background (`#10151a`), controls (`#202b32`), and gold income highlight have distinct roles. Chromium asserts the computed colors match |
| Local automated regression gates | `npm test` 355/355 and Python unittest 159/159 pass; exact `ЧЧ:ММ` field hint and placeholder are asserted in Chromium |
| Android 35 WebView constructor flow | Run #47845572497 passed the constructor baseline, simulation label, virtual 30-minute/1-order updates, unchanged Fact values, scenario restore/reset, and export dialog. The run's independent accessibility gates are tracked below. |
| Android live-capture lifecycle regression | M4 workflow [#47865907022](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47865907022) passed Android 35 screen-off/wake on source `9fb48d9` and logged `OVERLAY_RESUMED_SAME_PROJECTION`. The optional OCR emulator probe was skipped; this is separate from original-signer acceptance. |
| Android 35 UI audit | Run [#47845572497](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47845572497) passed the constructor flow, XLSX import, large-font form, and QA-signed transfer; its two Settings touch targets were under 48 dp. Source `a08450f` expands the Settings Back and Save hit areas; run [#47858328301](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47858328301) confirmed the new XML bounds, then Quickstep ANR intercepted slot-form input and stopped the matrix. Its transfer duration check also stopped at 5.5 h instead of 6.5 h. The QA driver now verifies every slider step and retries only after an observed launcher ANR. New Android rerun required; the interrupted run is not acceptance. |

## Release status

Source candidate: 1.7.51 / versionCode 65, application ID `ru.courier.finance.transfer`.

Release acceptance remains open. `python3 build.py --check-signing` reports the signing files are missing. The authorized private-Library search did not expose the named signing archive, and Adele's signing computer is not an available execution environment here. No production key was generated or copied. CI's unsigned transfer APK is not a deliverable and has not been installed with the original certificate. Do not present this source candidate as a delivered APK.
