# Home rhythm constructor · 1.7.52

## Scope

Add an offline scenario builder inside the existing Home rhythm card. Fact mode, other screens, and the five-action bottom navigation remain in place. Scenario values are virtual and must not enter saved facts, money, forecast history, calibration, or exports.

## Acceptance evidence

| Criterion | Result |
| --- | --- |
| Fact / Constructor switch stays in the existing Home rhythm card | Browser and Android 35 WebView PASS. Run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494) verified the Fact baseline, visible simulation label, +30 minute/+1 order controls, unchanged Fact values, scenario restoration after switching modes, and reset. |
| Constructor starts at zero additions; displayed totals start at period facts | PASS in unit and browser checks; entering 12:00 added hours to a 10-hour fact produces 22 simulated hours |
| Additional hours and orders support exact editing and bounded step controls | PASS in unit and browser checks; 30-minute and one-order steps |
| Pace, goal percentage, excess/deficit, time reserve, and future-slot needs recalculate immediately | PASS using the existing period pace and reserve formulas |
| Virtual additions remain isolated, rebase on new facts, reset to zero, and clear on period change | PASS in unit/browser state checks; saved facts/settings/forecast state are compared before and after |
| Calendar row and above-goal icon are orange | PASS; tests inspect the rendered SVG colors |
| Home/Forecast card colors | PASS; both use `#171e23`; page background is `#10151a`, controls `#202b32`, income surface gold |
| Settings reference details | Browser PASS: label «Ставка за час» and a 48×48 dp outlined theme button |
| Local suites | PASS: JavaScript 355/355; Python 162/162 |
| Android 35 UI / real WebView | Retest pending for zero-based inputs. Run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494) exercised the earlier constructor behavior and passed unrelated field-label, XLSX, large-font, and QA-signed transfer checks. That run's separate Settings accessibility gate failed on «Остальные условия». |

## Release status

Candidate source: **1.7.52 / versionCode 66**, application ID `ru.courier.finance.transfer`. Branch lineage is preserved from the signed 1.7.50/code 64 source; no database identity or migration was changed.

Exact source `064f1ae977214e96ebbb64eb2e8844e97e42d8c8` was built in run [#47887977494](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47887977494), unsigned artifact 16091695586. Original certificate, package, code 66, 16 KiB alignment and 35 packaged web files were verified. Signed APK SHA-256 `98029e347d1bb6f386014350ce021906e4d6c44748634d4fdf67350c71e415d6`. The exact signed 1.7.50 → 1.7.52 in-place upgrade passed in an offline Android 34 guest; installed SHA, UID and saved backup bytes matched before first launch. Delivered privately. This is not a full native WebView or forecast-accuracy acceptance.

The full Android 35 suite retains a separate 48 dp Settings touch-target failure for «Остальные условия». The signed update verdict does not replace that accessibility acceptance.
