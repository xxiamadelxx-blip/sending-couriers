# Project context

## Working branch and release status
- One working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge before acceptance.
- **Installed release: 1.7.36**, as confirmed by the owner on 2026-12-02. Current candidate: **1.7.37 / versionCode 51**; not released. Package: `ru.courier.finance.transfer`.
- Treat subsequent changes as the post-1.7.36 candidate. Before releasing, verify update from the original production-signed 1.7.36 to 1.7.37 with the same signing certificate. CI now rebuilds the historical 1.7.36 source with a QA key; that is useful migration evidence, not production-signing proof.
- Never substitute a test key for the original signer. An unsigned transfer artifact or test-signed build is not an update for the owner.

## Boundaries
- [Architecture](ARCHITECTURE.md) and [repository rules](../AGENTS.md). Local finances, SQLite and SharedPreferences; weather is optional. No feature, data, visual, or contract changes during cleanup.
- Historical acceptance and refactor evidence: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Verified baseline for this package
- Source `d3ca9a6`: [M4 Android OCR and build](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46928019597) passed with synthetic fixtures; private video QA not run.
- Same app tree at `4a4efc0`: [code quality and Android 35](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46931433606) passed, including 295 JS / 99 Python, both test builds and all six UI gates. Upgrade used temporary signing only.

## Current batch and next step
- [Residual audit](REFACTOR_REMAINING_AUDIT.md) records confirmed findings, limitations and what stays. The packager now puts the synthetic video in the dedicated debug probe only; CI will assert what each actual APK contains.
- Packaging was verified in [M4 CI](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46935497636); all six [Android 35 UI gates](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46935497646) passed on the pre-candidate SHA. Run fresh CI for the candidate version and keep the original-signer check open until run.
