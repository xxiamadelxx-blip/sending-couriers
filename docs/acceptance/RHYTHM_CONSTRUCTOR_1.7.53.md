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
| Regression suites | `CHROME_PATH=/usr/bin/chromium npm test`: 355/355; Python unittest: 162/162. UI fixtures are synthetic and validate behavior/layout only |
| Android 35 WebView and in-place update | Pending exact-source UI Audit; expected source pair is signed 1.7.52/code 66 → QA-signed 1.7.53/code 67 |
| Original-signer APK | Pending authorized signer handoff; do not treat QA-signed/unsigned output as a release |

## Build identity and delivery

Candidate: **1.7.53 / versionCode 67**, application ID `ru.courier.finance.transfer`. The candidate follows signed 1.7.52/code 66 and does not change the local database identity. No 1.7.53 APK is currently claimed as built, signed, installed, or delivered.

The immediately preceding signed release is 1.7.52/code 66, original-key APK SHA-256 `98029e347d1bb6f386014350ce021906e4d6c44748634d4fdf67350c71e415d6`. Its source, CI artifact and installation evidence are recorded in [Project Context](../PROJECT_CONTEXT.md). Follow [the original-signer handoff](../../signing/README.md) for a future signed build.
