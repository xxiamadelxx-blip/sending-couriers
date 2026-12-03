# Project context

## Working branch and release status
- Working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge or deliver an APK before full acceptance.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), [audit and test evidence](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- Product source `8cb56e8`: 300 JavaScript and 118 Python regressions passed. Five targeted browser suites also passed on the 30 web assets extracted from the original-signed candidate; all 30 match this source byte for byte.
- [Android 35 M4/M6](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46991491378) passed offline synthetic video OCR, forecast persistence and restart/catch-up on `d7bd8c`. The same probe passed on current product source in [run 47000885872](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000885872). [Historical Android smoke](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46991500520) passed independently; it is not acceptance of the current original-signed update.
- [Exact original-signer Android 35 upgrade](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47009699863) passed: released 1.7.36 retained the light theme and a synthetic slot (4 h, 8 orders, 1,200 ₽) after updating in place and exporting native JSON. Package, certificate, permissions and all nine common SQL assets match the shipped APK.
- All ten remaining old browser scenarios also differ on the shipped baseline; their corresponding current checks and any remaining coverage gaps are listed in the [audit](REFACTOR_REMAINING_AUDIT.md#legacy-browser-scenario-triage). Do not mark the old suites as passing or use them to justify a formula or UI change.

## Next pending item
- Owner visual review of the synthetic [Android screens](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000891355) is pending. No release or merge until acceptance; no installation on the owner's working phone is needed for review.
