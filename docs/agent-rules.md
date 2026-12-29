# Подробные проектные правила · сохранённая редакция

Полный текст исходного AGENTS.md от 2026-12-29. Действующие технические, продуктовые, лицензионные, QA и safety требования сохранены. **Только порядок чтения, расположение текущего контекста и исторические статусы заменены новым [AGENTS.md](../AGENTS.md) и индексом [docs](README.md).** Датированные указания нельзя применять вместо более позднего решения владельца. Читайте относящийся к задаче раздел, не загружайте этот файл целиком при старте.

# Project rules

## Source of truth

- Read [active context](../docs/PROJECT_CONTEXT.md), this file and the one relevant domain from [documentation map](../docs/DOCUMENTATION_MAP.md). Never preload historical reports or cross-project context. Verify current HEAD/tag and WIP; this review branch does not authorize merge, release or alternative development branch.
- Verify version/package in `app/build.gradle`; verify behavior in current source and current-SHA test results. Older reports describe only their cited SHA. Version metadata in a development checkout does not identify the release installed by the owner; check Project Context before setting an upgrade baseline.
- Financial rules and pure calculations live in `web/core.mjs`; screen state and persistence adapters are coordinated by `web/app.mjs`. Android integration is in `android/src/ru/courier/finance/`; the WebView contract is `CourierNative` in `MainActivity`.

## Changes and tests

- For changes to mobile interactions, apply the [Steady Income design profile](../.agents/skills/steady-income-design/SKILL.md) with the existing UI audit.

- Follow [bounded engineering workflow](../docs/ENGINEERING_WORKFLOW.md) and [context maintenance](../docs/DOCUMENTATION_MAP.md): one current checkpoint, exact evidence, owner decisions in the owning spec, archive history and keep startup <=12 KiB target. No new milestone, duplicated reports or obligatory research; continue independent authorized work instead of looping unchanged blockers.

- Preserve existing behavior, user facts and settings. Never clear user data or weaken a failing test to obtain PASS.
- Use ub-mode: first reproduce behavior, add/fix a regression test, make the smallest change, run affected checks, inspect the diff, then commit one coherent step.
- Run `npm test` and `python3 -m unittest discover -s tests -v` for code changes. Run `git diff --check` before committing.
- For frontend or styling work, first read and follow [the `ui-quality-audit` project skill](../.agents/skills/ui-quality-audit/SKILL.md). Capture and inspect real screens, exercise interactions with Playwright/Android, measure layout, run Axe, and preserve visual baselines; never auto-approve or silently regenerate them.
- For Android changes, use the existing `.github/workflows/ui-audit.yml` emulator path and report the exact commit, run and artifact. A local build, old CI result, screenshot, XML check or synthetic signer does not prove other gates.
- Keep `main` unchanged until accepted. Record PASS, FAIL, BLOCKED or NOT RUN; do not infer a result for a check that did not execute.

## Design exploration

- For a TryJuice design preview, use [`docs/TRYJUICE_WORKFLOW.md`](../docs/TRYJUICE_WORKFLOW.md). The API key is the GitHub Repository Secret `JUICE_API_KEY`; do not search for it in files or print it.
- Before preparing a new internal-interface preview for Steady Income, read the current [owner design feedback](../design/juice/OWNER_FEEDBACK_2026-12-05.md); do not implement a new internal design until the owner approves it. The approved Steady Income launch reference is scoped to the app name, icon, and launch screen.

## Product and release safeguards

- Keep financial calculations local; do not add an AI dependency, paid API or server to the calculation path. Preserve unknown values as unknown and keep money, hours, active work and slot duration semantically distinct.
- Do not alter application IDs, signing identity or existing data migrations without explicit product need and regression evidence. Never generate a replacement release key, commit a keystore/password, or publish signing material.
- Production releases use only `.github/workflows/android-release.yml`, dispatched from the protected default branch with a version tag already merged to that branch. The workflow consumes `STEADY_INCOME_SIGNING_ARCHIVE_B64` only inside the protected `android-production-release` environment, validates alias `courier-transfer` and the pinned certificate SHA-256 `eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1`, checks version monotonicity and an offline in-place update from the latest original-signed 1.7.57/code71 source baseline, then creates the GitHub Release. Never publish an unsigned or QA-signed APK as a release.
- Never recover the production archive into a Codex checkout or store it in source control, logs, artifacts or an unprotected environment. The owner provisions the reviewed environment and secret using [`signing/README.md`](../signing/README.md); new sessions use the same workflow and do not depend on local agent files. A GitHub API 403 while listing secret values does not show whether a secret exists. Confirm access only through the approved workflow's runtime check; do not dump secret values.
- `build.py --check-signing` is a local diagnostic for an explicitly authorized signer copy, not a release gate. `--test-signing` remains QA-only. The release workflow is the only supported publication path and must use the latest signed GitHub Release or, for the first 2.0.0-alpha.1 release, rebuild the exact latest original-signed 1.7.57 source and sign that baseline with the pinned original key before the Android update test. Do not create a replacement key.
- Do not make visual redesign changes without the owner's approval. Technical layout checks do not constitute visual approval; visual PASS requires owner review of real Android captures.
- Keep private user data out of logs and artifacts. Make project changes in this repository; keep local build outputs in ignored `build/`.

## Completion

Summarize what changed, the exact commit, commands and observed results, remaining NOT RUN/BLOCKED checks, and the next unfinished stage. Do not call the project or a release complete while required acceptance gates remain open.
