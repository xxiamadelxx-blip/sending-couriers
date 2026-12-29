# Steady Income — active gates (2026-12-20)

Source and release identities: [active context](docs/PROJECT_CONTEXT.md). A gate changes only with new, scoped evidence; historical milestone log: [archive](docs/archive/context-2026-12-20/MILESTONES.md).

| Gate | State at review | Evidence / next action |
|---|---|---|
| Candidate identity | PASS static | 2.0.0-alpha.2/code73 on `codex/steady-income-alpha2`. |
| Latest privately signed baseline | HISTORICAL PASS (installation/storage scope) | 1.7.57/code71; exact APK and evidence in context. Verify the owner's actual installed build before device upgrade. |
| Release Chromium setup | PASS historical | PR #21 merged; [#48160499431](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/48160499431) unsigned inputs job succeeded. |
| Protected signing job / original key | BLOCKED/UNKNOWN | Job cancelled before steps. Earlier permission 403 did not prove missing secret. Owner-authorized protected environment and original signer runtime check only; see [runbook](signing/README.md). |
| Alpha signed update, retention, publication | NOT RUN / unpublished | No GitHub Release listed, no new signed APK; do not generate or use a replacement key. |
| JS/Python/browser checks of active source | PASS local | 362 JS, 185 Python and 18 Playwright. [Verification](VERIFICATION.md). |
| Android 35 full UI / native behavior | Exact-HEAD CI UI jobs SUCCESS; physical/native real capture separate | [Run 51862416163](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/51862416163) at 5da28310: code-quality and ui-audit success, capture-build skipped. No original-signer/physical-device proof. |
| Offline forecast and immutable journal | Static/targeted fixture PASS | Existing wiring and regression tests; actual confirmed real-history MAE target remains OPEN. |
| Forecast Lab parity | OPEN | Distinct from CF accuracy; [domain contract](docs/OFFLINE_ADAPTIVE_FORECAST.md). |
| OCR/live capture and manual review | Targeted synthetic PASS; real input OPEN | See [defect status](docs/CURRENT_DEFECTS.md) and [live acceptance](docs/LIVE_CAPTURE_ACCEPTANCE.md). Multi-order counting ambiguity is not resolved by synthetic distinct-ID tests. |
| Visual approval / accessibility | Historical acceptance only | Preserve approved SHIFT CONTROL and brand. Verify current affected screen with normal input, 48px/48dp targets, Axe, actual Android captures; no automatic owner approval. |
