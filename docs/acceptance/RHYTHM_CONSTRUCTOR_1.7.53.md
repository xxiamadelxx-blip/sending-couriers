# Home rhythm constructor · 1.7.53

## Scope

Follow-up to signed 1.7.52: constructor fields now represent additions from zero. The simulated summary is calculated as actual period facts plus the virtual additions. The Fact mode, approved SHIFT CONTROL styling, five-item navigation, period calendar accent, and goal icon accent are retained.

## Acceptance evidence

| Criterion | Result |
| --- | --- |
| Initial values | Unit and browser checks: `0:00` additional hours and `0` additional orders, regardless of current facts |
| Additions and displayed totals | Browser regression: 10 actual hours + 12 added hours = 22 simulated hours; 22 actual orders + 3 added = 25 simulated orders |
| Controls and exact input | PASS locally: 30-minute / 1-order steps, HH:MM and integer editing, no negative additions |
| Reset and changing facts | PASS locally: reset clears additions; new facts rebase totals while preserving additions; changing period starts at zero |
| Data isolation | PASS locally: facts, earnings, terms, forecast journal/calibration and exports remain unchanged |
| Forecast slot calculation | Uses the existing configured target and whole-period balance formulas; remains separate from the forecast model |
| Regression suites | JS 355/355; Python 165/165 at exact SHA. UI fixtures validate behavior/layout only |
| Android 35 WebView and QA-signed update | Android 35 run [#47913953834](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47913953834) passed the WebView constructor flow, Settings labels, XLSX import, large-font form and QA-signed update. Full Android UI audit retains the separate 48 dp Settings touch-target failure for «Остальные условия». Neither check establishes forecast accuracy. |
| Original-signer APK | PASS; exact offline Android 34 installation and saved bytes before first launch |

## Build identity and delivery

Signed release **1.7.53 / versionCode 67**, application ID `ru.courier.finance.transfer`.

Exact source `6b7b48e9d62b231c74653f622563dcefb4659d15` was built in run [#47913953834](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47913953834), unsigned artifact 16101512394. Original certificate, package, code 67, 16 KiB alignment and 35 packaged web files were verified. Signed APK SHA-256 `f58fa614391434bdb81766b0bb171b4864bb35fe4765bca11315cbbb13a2b4bc`. The exact signed 1.7.52 → 1.7.53 in-place upgrade passed in an offline Android 34 guest: installed SHA, UID and saved backup bytes matched before first launch. Delivered privately.

## Alpha.2 financial scenarios

The constructor displays income from existing facts, income with virtual additions and the difference. Its future-slot scenario assumes the minimum orders needed to meet the period pace target. Both estimates use the period's tariff and the existing settlement rules. Previously paid rewards reduce the outstanding balance. Premiums are conditional on the scenario and absent when the settled period has a recorded adjustment, which is shown separately. Future tips, external bonuses and deductions remain unknown. Reset clears virtual additions and the existing slot control keeps its selected duration.
