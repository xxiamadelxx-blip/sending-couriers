# Home rhythm constructor · 1.7.52

## Scope

Signed release of the offline scenario builder inside the existing Home rhythm card. Fact mode, other screens, and the five-action bottom navigation remain in place. The approved period calendar and goal accents are included.

## Acceptance evidence

| Criterion | Result |
| --- | --- |
| Fact / Constructor switch stays in the existing Home rhythm card | Browser and Android 35 WebView PASS. Run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494) verified the Fact baseline, visible simulation label, bounded controls, unchanged Fact values, scenario restoration after switching modes, and reset. |
| Constructor inputs and target | Inputs showed the current period totals; target came from configured payment terms. The following 1.7.53 correction changes inputs to zero-based additions. |
| Pace, goal percentage, excess/deficit, time reserve, and future-slot needs recalculate immediately | PASS using the existing period pace and reserve formulas |
| Simulation state is isolated from facts and exports | PASS in unit/browser state checks; saved facts/settings/forecast state are compared before and after |
| Calendar row and above-goal icon are orange | PASS; tests inspect the rendered SVG colors |
| Home/Forecast card colors | PASS; both use `#171e23`; page background is `#10151a`, controls `#202b32`, income surface gold |
| Settings reference details | Browser PASS: label «Ставка за час» and a 48×48 dp outlined theme button |
| Local suites | JavaScript 355/355; Python 162/162 |
| Android 35 UI / real WebView | Constructor, field labels, XLSX import, large-font form, and QA-signed transfer smoke PASS in run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494). The full workflow had a separate Settings accessibility failure: «Остальные условия» did not meet the 48 dp target. |

## Signed release and update

Version **1.7.52 / versionCode 66**, application ID `ru.courier.finance.transfer`. Exact source `064f1ae977214e96ebbb64eb2e8844e97e42d8c8` was built in run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494), unsigned artifact `16091695586`. Original certificate and 16 KiB alignment were verified. Signed APK SHA-256: `98029e347d1bb6f386014350ce021906e4d6c44748634d4fdf67350c71e415d6`.

The signed 1.7.50→1.7.52 in-place upgrade passed in an offline Android 34 guest; installed SHA, UID, and saved backup bytes matched before first launch. Delivered privately. This is not forecast-accuracy acceptance.
