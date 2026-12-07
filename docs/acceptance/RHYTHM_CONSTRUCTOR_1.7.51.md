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
| Future-slot orders use the entire current period's accumulated order balance | Pass; checked at multiple selected slot lengths |
| No-order time is limited by the slot length and accumulated target-pace time balance | Pass |
| New facts rebase the virtual scenario and keep the user's delta; switching period resets it | Pass in state unit tests and browser flow |
| Simulation leaves entries, settings, forecast journal, and closures unchanged | Pass in browser storage comparison |
| Calendar icon is visibly orange | Pass after direct SVG color fix; UI test compares icon color to selected SHIFT CONTROL accent |
| Local automated regression gates | `npm test` and Python unittest passed on the candidate source before commit |

## Release status

Source candidate: 1.7.51 / versionCode 65, application ID `ru.courier.finance.transfer`.

Release acceptance remains open. This workspace has no Android SDK/emulator/adb and `python3 build.py --check-signing` reports that production signing files are missing. No production key was generated or copied. The candidate has not been built, signed, installed over authentic 1.7.50, or checked for Android-side data retention. The Chromium preview is not Android WebView or install verification. Do not present this source candidate as a delivered APK.
