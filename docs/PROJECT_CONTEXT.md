# Project context

## Working branch and release status
- One working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge before acceptance.
- **Installed release: 1.7.36**, as confirmed by the owner on 2026-12-02. Current branch builds still declare 1.7.36 / versionCode 50 in source; they are development builds, not a new release. Package: `ru.courier.finance.transfer`.
- Treat subsequent changes as the post-1.7.36 candidate. Before releasing, set a new version and a versionCode higher than the installed release, preserve the original application ID and signing certificate, then verify upgrade from installed 1.7.36. The existing 1.7.35 → 1.7.36 gate is historical compatibility evidence, not proof of that upgrade.
- Never substitute a test key for the original signer. An unsigned transfer artifact or test-signed build is not an update for the owner.

## Boundaries
- [Architecture](ARCHITECTURE.md) and [repository rules](../AGENTS.md). Local finances, SQLite and SharedPreferences; weather is optional. No feature, data, visual, or contract changes during cleanup.
- Historical acceptance and refactor evidence: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Verified baseline for this package
- Source `d3ca9a6`: [M4 Android OCR and build](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46928019597) passed with synthetic fixtures; private video QA not run.
- Same app tree at `4a4efc0`: [code quality and Android 35](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46931433606) passed, including 295 JS / 99 Python, both test builds and all six UI gates. Upgrade used temporary signing only.

## Current batch and next step
- [Residual audit](REFACTOR_REMAINING_AUDIT.md) records confirmed findings, limitations and what stays. The packager now puts the synthetic video in the dedicated debug probe only; CI will assert what each actual APK contains.
- Verify the updated packaging in source-built M4 and WebView CI. Then resolve or explicitly defer the remaining audit items and validate the post-1.7.36 candidate against the actual installed baseline. Do not mark the project or release complete.
