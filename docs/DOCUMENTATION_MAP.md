# Documentation map and context budget

## Startup (always)
- [AGENTS](../AGENTS.md), [context entry](context.md) → [PROJECT_CONTEXT](PROJECT_CONTEXT.md), [milestones](milestones.md). Then choose one task domain and load only its canonical files below. Reconcile source, branch SHA and owner-approved WIP; do not preload all historic reports.
- [MILESTONES](../MILESTONES.md) for active gates; [VERIFICATION](../VERIFICATION.md) for exact evidence; [CURRENT_DEFECTS](CURRENT_DEFECTS.md) for suspected/known issues. These have distinct responsibilities; do not repeat entire tables in context.

| Domain | Active sources to read when needed |
|---|---|
| Architecture, persistence, offline | [ARCHITECTURE](ARCHITECTURE.md), source, SQLite schema, relevant tests. |
| Forecast and accuracy | [OFFLINE_ADAPTIVE_FORECAST](OFFLINE_ADAPTIVE_FORECAST.md), web/forecast-count.mjs, forecast.mjs, forecast-ui.mjs; source/evidence by exact revision. |
| Financial model, constructor, payouts | web/core.mjs, rhythm-simulation.mjs, [constructor acceptance](acceptance/RHYTHM_CONSTRUCTOR_1.7.53.md), [premium acceptance](acceptance/PAYOUT_PREMIUM_INCLUSION_2026-11-04.md), matching test fixtures. |
| Android capture and reconciliation | [LIVE_CAPTURE_ACCEPTANCE](LIVE_CAPTURE_ACCEPTANCE.md), web/live-capture.mjs, m4/src/main/java, [M5](acceptance/COURIER_FORECAST_VIDEO_IMPORT_M5_2026-10-31.md). |
| UI/visual direction | [owner feedback](../design/juice/OWNER_FEEDBACK_2026-12-05.md), [ui-quality-audit skill](../.agents/skills/ui-quality-audit/SKILL.md), [UI defects](ui-audit/DEFECTS.md), [TryJuice workflow](TRYJUICE_WORKFLOW.md) if explicitly needed. |
| Release | [signing runbook](../signing/README.md), .github/workflows/android-release.yml, app/build.gradle, current tag/release/jobs. |

## Historical and evidence material (not startup or authority)
- [Revision archive](archive/context-2026-12-20/README.md): previous context, milestones and verification preserved; no decision or old evidence deleted.
- [FORECAST_CONTEXT](FORECAST_CONTEXT.md), [old forecast implementation plan](COURIER_FORECAST_AGENT_IMPLEMENTATION_PLAN.md), [weather/forecast fixes](COURIER_FINANCE_WEATHER_FORECAST_FIX_ONLY.md), [October forecast report](COURIER_FORECAST_AUTONOMOUS_MODEL_ANDROID_REPORT_2026-10-23.md): historical design paths, not active rules. Use current model contract and source; open only for a specific historical question.
- [REFACTOR_REMAINING_AUDIT](REFACTOR_REMAINING_AUDIT.md), [prior refactor archives](archive/), [UI audit evidence](ui-audit/README.md), [acceptance reports](acceptance/), [CHANGELOG](../CHANGELOG.md): original paths retained for existing links, fixtures and audit history. Old PASS applies to named build, not current source. Avoid loading large reports unless relevant.

## Maintenance rule
- Budget: AGENTS + active context target <=12 KiB UTF-8 combined (soft cap); context alone <=8 KiB. When exceeded, deduplicate then archive dated snapshots with original paths/SHA and working pointers; no silent decision deletion. Keep a single active status per issue, evidence one row/one link, history in archive. Milestones target <=6 KiB, verification <=6 KiB excluding genuinely required evidence index. Update existing row instead of appending release diaries.
- Record owner corrections once in the owning spec (date, reason, scope, actual approval and regression); infer nothing, keep unresolved decisions distinct. Context only points to the durable rule. If contradictory documents, source determines observed implementation, owner-approved specification determines expected behavior; make the divergence explicit instead of changing either silently.
- Each checkpoint: source SHA, status, exact test/evidence, remaining blocker, next executable action. No old green retesting without relevant change; no fake PASS, no repeating failed setup without changed conditions. Archive older checkpoints with SHA; never delete private data, historical release proofs or referenced QA APKs/assets.
