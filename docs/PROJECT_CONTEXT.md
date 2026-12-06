# Project context — current authority

Updated 2026-12-06. The following supersedes obsolete branch/version statements in the historical checkpoint below.

- Canonical development branch: `feature/live-order-capture`. Remote HEAD observed before this documentation change: `55e750f220d9c302f7032512f28a669dc1499c0e`, versionName 1.7.44 / versionCode 58 in app/build.gradle. This is source metadata, NOT proof of installation or last delivered APK. Preserve and reconcile any newer local candidate before editing; do not revert uncommitted work to remote HEAD.
- Product: local Android Java + WebView, offline deterministic forecast and financial rules, no AI/paid API/server for calculations. Package `ru.courier.finance.transfer`, established original certificate and alias per signing/README.md. No clearing data, replacement signer, package changes or version rollback.
- Current owner goal: deliver a genuinely installable update with the working offline forecast model, corrected capture widget, corrected slider and clipped/contained forecast explanation. Do not stop at screenshots or tests. Preserve approved Home and existing navigation/visuals. Unapproved SHIFT CONTROL/Juice redesigns remain separate, not blockers to routine fixes.
- Forecast: implement/verify real primary runtime path `CF_BASELINE_DOW_HOUR` using weekday/hour historical evidence and explicit working windows, separate initial forecast from intraday updates, persist predicted vs actual values and bounded calibration. Distinguish active/order interval unions, available/online time, idle gaps and unknown observations. Distinct multi-order IDs count separately; overlapping minutes do not double count. Do not invent amounts or hours; never use future facts in backtests. Compare chronological out-of-sample results with old model, disclose sample size, error and interval coverage; target small practical error (2–3 orders), not an unsupported guarantee. Avoid implausible broad ranges through validated model/calibration, not cosmetic clipping.
- Capture: overlay start/pause/stop, bounded queue, verified green count, manual correction of missing order ID/times after stop, real light/dark cards including rating footer/large lower gap, dedup by ID and explicit import only. Payment not required for forecast. Preserve video-import fallback unless removal is explicitly approved. Test real Android behavior separately from browser/desktop replay.
- Slider: minimum orders/target pace interaction, touch and keyboard behavior, no unintended main screen redesign; forecast explanation must remain within viewport and card layout. Verify actual mobile WebView.
- Version baseline: determine installed version from actual owner-confirmed APK or device evidence; historical 1.7.36 is not current authority. Prior delivery records and versionCode from authentic APKs must be reconciled before choosing next version. Never assume latest local candidate has been installed.
- Signing continuity: stable original signer backup described in signing/README.md. Verify usability in every new environment; retain a private persistent authorized recovery source across work cycles. Current documentation-only audit did not establish access to private key or exact installed APK. No new key created.
- Queue and release criteria: [MILESTONES](../MILESTONES.md), [ROADMAP](ROADMAP.md), [RELEASE_GATE](RELEASE_GATE.md). Existing code, tests and exact-commit records outrank historical assertions. Preserve old checkpoint for provenance.

## Historical checkpoint (not current branch or installed-version authority)
## Working branch and release status
- Working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge or deliver an APK before full acceptance.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), [audit and test evidence](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- The owner accepted the revised secondary screens (Period, Forecast and Add Slot) on 2026-12-03. Home was kept visually unchanged. [Android 35 UI audit](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47052138415) on `cc18ea3` also verified that switching apps retains the focused tax field, its selection and the keyboard.
- The [original-signer in-place test](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47084324753) verified the built `cc18ea3` candidate over the authentic released 1.7.36. A synthetic slot (4 h, 8 orders, 1,200 ₽), light theme and native JSON export survived. This proof refers to that binary, not a future build.
- The newer Home refactor in `30e765f` removes the cloned/intermediate DOM. Eight Chromium before/after screenshots (empty and populated, dark/light, 360/390 px) were byte-identical; 303 JS and 118 Python tests passed. [Native UI audit for this block](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47089744903) was started. Follow its conclusion, not the earlier binary.
- The [audit](REFACTOR_REMAINING_AUDIT.md#legacy-browser-scenario-triage) records ten historical browser files that also failed on 1.7.36. The dashboard/tariff/slot journey in `carousel-ui.test.mjs` now passes all four current width/theme combinations, including legacy history edit and pause preservation. This is coverage of the approved current UI, not a claim that the old layout on 1.7.36 matches the new one.

## Signing checkpoint
- The original private Library backup was fetched into a clean workspace and used to sign the existing unsigned 1.7.37 transfer APK. Android build-tools confirmed the same certificate and package as authentic 1.7.36, with versionCode 50 → 51. The unsigned APK was rejected. This is signature and package verification, not a new app build or emulator upgrade run.
- Use the [signing runbook](../signing/README.md) for private recovery and the `--previous-apk` gate before delivering another APK.

## Next pending item
- Recover remaining browser scenarios using current approved interactions and unchanged financial contracts; then finish the residual code audit and repeat package acceptance for the final exact candidate. Keep the approved visuals, main branch and release unchanged.

## Live capture checkpoint
- Working branch `feature/live-order-capture` builds on `fix/home-pace-slot-1.7.38`. The user-visible entry point is in saved slots. Existing video import remains available.
- [GitHub run 47571021602](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47571021602) passed JavaScript and Python regressions, Android unit tests and the unsigned transfer build on `26117be`. It did not launch Android or use installation credentials.
- No real Yandex Pro files or signed-in test device were available in the active environment. The original signer is accessible via the signing runbook; the previously delivered 1.7.38 is the comparison baseline, not a confirmed installation on the owner’s phone. See [live capture milestones](../MILESTONES.md) for the open device and signing gates.

- In 1.7.39 the floating timer opens compact pause/stop controls, not an expandable results panel. Manual stop opens in-app review; system stop keeps recoverable results without opening a window.
