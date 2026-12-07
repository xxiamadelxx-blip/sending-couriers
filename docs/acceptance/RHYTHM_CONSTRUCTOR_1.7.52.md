# Home rhythm constructor · 1.7.52

## Scope

Add an offline scenario builder inside the existing Home rhythm card. Fact mode, other screens, and the five-action bottom navigation remain in place. Scenario values are virtual and must not enter saved facts, money, forecast history, calibration, or exports.

## Acceptance evidence

| Criterion | Result |
| --- | --- |
| Fact / Constructor switch stays in the existing Home rhythm card | Browser PASS; prior Android WebView matrix passed on source 1.7.51. The 1.7.52 Android matrix did not reach its constructor assertions because JSON file selection failed first. |
| Constructor starts from current period facts and the configured target | PASS in unit and browser checks |
| Hours and orders support exact editing and bounded step controls | PASS in unit and browser checks; 30-minute and one-order steps |
| Pace, goal percentage, excess/deficit, time reserve, and future-slot needs recalculate immediately | PASS using the existing period pace and reserve formulas |
| Virtual state remains isolated, rebases with new facts, and resets on period change | PASS in unit/browser state checks; saved facts/settings/forecast state are compared before and after |
| Calendar row and above-goal icon are orange | PASS; tests inspect the rendered SVG colors |
| Home/Forecast card colors | PASS; both use `#171e23`; page background is `#10151a`, controls `#202b32`, income surface gold |
| Settings reference details | Browser PASS: label «Ставка за час» and a 48×48 dp outlined theme button |
| Local suites | PASS: JavaScript 355/355; Python 162/162 |
| Android 35 UI rerun for 1.7.52 | Run [#47884359256](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47884359256) built the test APK and passed the QA-signed transfer smoke, but the UI matrix stopped at a stale «Ставка» selector before exercising the constructor. The selector now expects «Ставка за час»; another Android run is required. Earlier run [#47878826623](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47878826623) stopped at DocumentsUI after launcher ANRs. |

## Release status

Candidate source: **1.7.52 / versionCode 66**, application ID `ru.courier.finance.transfer`. Branch lineage is preserved from the signed 1.7.50/code 64 source; no database identity or migration was changed.

The original signing key is not available in this Cloud environment. `python3 build.py --check-signing` reports missing production signing files. The exact archive-name search returned no Google Drive match; private-Library file access and Adele's signer computer are unavailable here. No new key was generated and no production key/password was copied.

No production-signed APK was built. The latest QA-signed 1.7.50→1.7.52 transfer smoke passed, but cannot establish compatibility with the installed 1.7.47 certificate. The current constructor Android check and original-signer in-place update remain open; do not label this candidate a release.
