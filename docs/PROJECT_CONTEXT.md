# Project context

## Working branch and release status
- One working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge before acceptance or deliver an APK before the full refactor is complete.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), and [residual audit](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- Android accepted the exact original-signed upgrade and retained a synthetic slot at the storage level. The exact signed UI data-entry and export sequence is not yet verified. [All six Android 35 UI gates](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46963517962) passed separately with a temporary QA signer.
- The [M4/M6 probe](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46972686851) verified synthetic video OCR, forecast persistence, offline behavior and restart recovery.
- On the candidate checkout: 299 declared JavaScript tests and 108 Python tests pass. Android unit and lint evidence is linked in the residual audit.
- The separate `premium-payout-ui.test.mjs` passes with the candidate assets and with those extracted from the released APK, at 360 and 390 CSS px. It checks the documented 2,380 ₽ before the period ends, 2,848 ₽ after it ends, both premium components, help dialog, and unchanged recorded facts. It does not replace or mark the full historical premium suite green.

## Next pending item
- Separate outdated legacy browser expectations from reproducible product debt using the released baseline and accepted requirements. Then complete final repository cleanup and acceptance; preserve current data, formulas, and UI. No testing on the owner's working device.
