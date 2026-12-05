# Project context

## Working branch and release status
- Working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge or deliver an APK before full acceptance.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), [audit and test evidence](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- The owner accepted the revised secondary screens (Period, Forecast and Add Slot) on 2026-12-03. Home was kept visually unchanged. The [final Android 35 UI audit](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47094499935) passed all six checks, including preservation of the tax field, its selection and keyboard after switching apps.
- The [signed in-place Android 35 test](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47094223409) installed candidate product `e7750ce` over the real 1.7.36 with the original certificate. The slot (4 h, 8 orders, 1,200 ₽), light theme and native JSON export survived.
- New changes after that package: Home renders once (eight identical Chromium screenshots), empty Forecast no longer opens a model worker, and the unreachable teaser and duplicate styles are removed. OCR scan reversal state is scoped to one frame; formulas, data schemas and accepted screen layouts are unchanged.
- See the [master-prompt acceptance ledger](acceptance/REFACTOR_ACCEPTANCE_2026-12-03.md) for final build, browser, offline OCR and native verification evidence. Historical findings and older runs are not current release gates.

## Signing checkpoint
- The original private Library backup was fetched into a clean workspace and used to sign the existing unsigned 1.7.37 transfer APK. Android build-tools confirmed the same certificate and package as authentic 1.7.36, with versionCode 50 → 51. The unsigned APK was rejected. This is signature and package verification, not a new app build or emulator upgrade run.
- Use the [signing runbook](../signing/README.md) for private recovery and the `--previous-apk` gate before delivering another APK.

## Next step
- Complete the release decision separately. The verified candidate remains unpublished and PR #19 remains draft and unmerged.
