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
| Local automated regression gates | `npm test` 355/355 and Python unittest 144/144 pass; exact `ЧЧ:ММ` field hint and placeholder are asserted in Chromium |
| Android 35 WebView constructor flow | Added to the native UI audit locally: verify the baseline, simulation label, virtual 30-minute/1-order updates, unchanged Fact values, scenario restore, and reset. CI is pending after the currently-running workflow |
| Android live-capture lifecycle regression | M4 workflow #47814454263 passed Android 35 screen-off/wake on source `72f1156`; this is the capture-lifecycle test, not proof of the original signer or constructor data retention |
| Android 35 UI audit | Workflow [#47814454235](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47814454235) passed source, browser, build, and QA-signed transfer-retention gates. Follow-up [#47822353707](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47822353707) passed the Android screen matrix, XLSX import, large-font form, and QA-signed transfer-retention checks, but accessibility snapshots found Forecast Back at 36 dp and Full slot slider at 44 dp. Both hitboxes are raised to 48 px; the drawn icon, 4 px track, and 18 px thumb remain compact. A browser bounds check verifies these targets. A native Android WebView constructor flow was added for baseline, simulated changes, unchanged facts, switch restore and reset; Android acceptance awaits a new run on these changes. M4 [#47822353689](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47822353689) passed with `OVERLAY_RESUMED_SAME_PROJECTION`. |

## Release status

Source candidate: 1.7.51 / versionCode 65, application ID `ru.courier.finance.transfer`.

Release acceptance remains open. This workspace has no production signing archive and `python3 build.py --check-signing` reports the signing files are missing. No production key was generated or copied. CI's unsigned transfer APK is available for authorized original-key signing, but no production-signed package has been installed over authentic 1.7.50. The Chromium preview does not prove Android WebView behavior or production update retention. Do not present this source candidate as a delivered APK.
