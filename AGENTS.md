# Project rules

## Source of truth

- Read `docs/PROJECT_CONTEXT.md` first, then this file and the relevant acceptance document.
- Verify version/package in `app/build.gradle`; verify behavior in current source and current-SHA test results. Older reports describe only their cited SHA. Version metadata in a development checkout does not identify the release installed by the owner; check Project Context before setting an upgrade baseline.
- Financial rules and pure calculations live in `web/core.mjs`; screen state and persistence adapters are coordinated by `web/app.mjs`. Android integration is in `android/src/ru/courier/finance/`; the WebView contract is `CourierNative` in `MainActivity`.

## Changes and tests

- Preserve existing behavior, user facts and settings. Never clear user data or weaken a failing test to obtain PASS.
- Use ub-mode: first reproduce behavior, add/fix a regression test, make the smallest change, run affected checks, inspect the diff, then commit one coherent step.
- Run `npm test` and `python3 -m unittest discover -s tests -v` for code changes. Run `git diff --check` before committing.
- For frontend or styling work, first read and follow [the `ui-quality-audit` project skill](.agents/skills/ui-quality-audit/SKILL.md). Capture and inspect real screens, exercise interactions with Playwright/Android, measure layout, run Axe, and preserve visual baselines; never auto-approve or silently regenerate them.
- For Android changes, use the existing `.github/workflows/ui-audit.yml` emulator path and report the exact commit, run and artifact. A local build, old CI result, screenshot, XML check or synthetic signer does not prove other gates.
- Keep `main` unchanged until accepted. Record PASS, FAIL, BLOCKED or NOT RUN; do not infer a result for a check that did not execute.

## Design exploration

- For a TryJuice design preview, use [`docs/TRYJUICE_WORKFLOW.md`](docs/TRYJUICE_WORKFLOW.md). The API key is the GitHub Repository Secret `JUICE_API_KEY`; do not search for it in files or print it.
- Before preparing a new internal-interface preview for Steady Income, read the current [owner design feedback](design/juice/OWNER_FEEDBACK_2026-12-05.md); do not implement a new internal design until the owner approves it. The approved Steady Income launch reference is scoped to the app name, icon, and launch screen.

## Product and release safeguards

- Keep financial calculations local; do not add an AI dependency, paid API or server to the calculation path. Preserve unknown values as unknown and keep money, hours, active work and slot duration semantically distinct.
- Do not alter application IDs, signing identity or existing data migrations without explicit product need and regression evidence. Never generate a replacement release key, commit a keystore/password, or publish signing material.
- Before any transfer APK work, run `python3 build.py --check-signing`. If this checkout has no key, recover the original from the owner's private Library using [the signing runbook](signing/README.md); a clean checkout is not proof the key was lost. Never create or copy a replacement key.
- Build an update against the authentic installed APK with `--previous-apk`; test in-place data preservation before delivery. A QA signer cannot update the installed app. Preserve the private signing source during cleanup.
- Do not make visual redesign changes without the owner's approval. Technical layout checks do not constitute visual approval; visual PASS requires owner review of real Android captures.
- Keep private user data out of logs and artifacts. Make project changes in this repository; keep local build outputs in ignored `build/`.

## Completion

Summarize what changed, the exact commit, commands and observed results, remaining NOT RUN/BLOCKED checks, and the next unfinished stage. Do not call the project or a release complete while required acceptance gates remain open.
