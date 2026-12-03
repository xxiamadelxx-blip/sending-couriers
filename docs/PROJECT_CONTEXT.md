# Project context

## Working branch and release status
- Working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge or deliver an APK before full acceptance.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), [audit and test evidence](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- The owner accepted the revised secondary screens (Period, Forecast and Add Slot) on 2026-12-03. Home was kept visually unchanged. [Android 35 UI audit](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47052138415) on `cc18ea3` also verified that switching apps retains the focused tax field, its selection and the keyboard.
- The [original-signer in-place test](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47084324753) verified the built `cc18ea3` candidate over the authentic released 1.7.36. A synthetic slot (4 h, 8 orders, 1,200 ₽), light theme and native JSON export survived. This proof refers to that binary, not a future build.
- New changes after that package: Home renders once (eight identical Chromium screenshots), empty Forecast no longer opens a model worker, and the unreachable teaser and duplicate styles are removed. OCR scan reversal state is scoped to one frame; formulas, data schemas and accepted screen layouts are unchanged.
- See the [master-prompt acceptance ledger](acceptance/REFACTOR_ACCEPTANCE_2026-12-03.md) for the browser command and precise coverage. Historical findings and older runs are not current release gates.

## Next pending item
- Finish verification on the final exact candidate: Android UI, offline OCR, and an original-signer update from authentic 1.7.36. Keep approved visuals, main and release unchanged.
