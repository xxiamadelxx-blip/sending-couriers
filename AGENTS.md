# Project rules

## Binding autonomous delivery protocol — 2026-12-06

The owner's command **«Продолжай работу»** (or «Продолжай») authorizes execution of all available approved tasks through delivery of the next installable update, not a plan, status-only response or request for routine permission.

1. Lock repository `xxiamadelxx-blip/sending-couriers` and the existing branch `feature/live-order-capture`. Inspect actual checkout/HEAD, uncommitted changes, upstream and already-delivered APKs. Preserve local WIP; never reset, force-push, switch to an obsolete refactor branch or overwrite other work. Keep main unchanged pending acceptance. Do not copy unverified claims from chat into PASS.
2. Read docs/PROJECT_CONTEXT.md, MILESTONES.md, docs/ROADMAP.md, docs/RELEASE_GATE.md, signing/README.md and applicable acceptance contracts. Reconcile conflicting historical statuses with exact current source and evidence. Begin actual signer preflight and authentic upgrade-baseline discovery immediately, in parallel in the sense of independent work, not only after implementation.
3. Resume existing WIP; otherwise take the nearest unfinished eligible criterion. Deliver coherent batches (forecast, widget, slider, layout bug, release); do not stop after one commit, audit, test, build or progress report. PASS means take the next eligible criterion immediately. Do not add unsolicited redesigns or new milestones.
4. Gauntlet: reproduce → regression test → smallest implementation → relevant real checks → inspect/fix → rerun → review → commit scoped changes → update MILESTONES with exact SHA/evidence and next executable action. Do not repeat unchanged accepted checks unless regression or dependency justifies it. Never fabricate CI, native behavior, forecast accuracy, signing or install success.
5. After at most three targeted unsuccessful attempts on one unchanged blocker, record exact failure, missing capability, affected gate and next independent task; keep gate open. Use genuinely available local/cloud alternatives. Missing emulator, private archive, external design approval or real card fixture does not halt independent implementation. Do not retry the same unchanged blocker endlessly. When the session limit actually prevents continuation, persist the exact checkpoint and next action.
6. Before every production build and at startup of each new execution environment, run `python3 build.py --check-signing` and follow signing/README.md. Reuse the original signer, never generate a substitute. Keep the signer outside Git and public CI; recover through the authorized private source. A new workspace is not loss of the original key. Never log/share the archive, credentials, private paths or file bytes. A prior certificate match is not proof of present private-key access. If this workspace cannot access the signer, continue from the same commit in the prepared private signing environment; do not ask the owner to send secrets or perform a manual test.
7. For release, authenticate the actual upgrade baseline using the original signer and package; require strictly higher versionCode than installed and all prior delivered builds. Do not assume a checkout version is installed. Use `--previous-apk` for production builds and the actual original-signed pair for Android in-place installation/data checks. No uninstall, clear-data, QA key, changed applicationId, or false release. Adapt stale hardcoded CI/version-pair gates to real versions with tests instead of bypassing them. Never publish an unsigned/test APK as the update.
8. Final deliverable is the actual signed APK, with accessible link or attached artifact, exact source SHA, package, versionName/code, public certificate fingerprint, APK SHA-256, fresh verification and truthful remaining gates. User authorization covers routine builds, tests, fixes and delivery of approved functionality, not public distribution or disclosure of secrets. If signing/acceptance is genuinely blocked, retain the exact unsigned candidate privately for later signing; report only the real external blocker after exhausting independent work.
9. Record each new owner requirement in docs/PROJECT_CONTEXT.md and applicable acceptance spec plus MILESTONES during the same cycle. Existing approved designs remain; new design changes require explicit approval. Continue until the agreed release gate is met or no independent task can be executed. Never treat documentation or an APK filename as the completed result.


## Source of truth

- Read `docs/PROJECT_CONTEXT.md` first, then this file and the relevant acceptance document.
- Verify version/package in `app/build.gradle`; verify behavior in current source and current-SHA test results. Older reports describe only their cited SHA. Version metadata in a development checkout does not identify the release installed by the owner; check Project Context before setting an upgrade baseline.
- Financial rules and pure calculations live in `web/core.mjs`; screen state and persistence adapters are coordinated by `web/app.mjs`. Android integration is in `android/src/ru/courier/finance/`; the WebView contract is `CourierNative` in `MainActivity`.

## Changes and tests

- Preserve existing behavior, user facts and settings. Never clear user data or weaken a failing test to obtain PASS.
- Use ub-mode: first reproduce behavior, add/fix a regression test, make the smallest change, run affected checks, inspect the diff, then commit one coherent step.
- Run `npm test` and `python3 -m unittest discover -s tests -v` for code changes. Run `git diff --check` before committing.
- For Android changes, use the existing `.github/workflows/ui-audit.yml` emulator path and report the exact commit, run and artifact. A local build, old CI result, screenshot, XML check or synthetic signer does not prove other gates.
- Keep `main` unchanged until accepted. Record PASS, FAIL, BLOCKED or NOT RUN; do not infer a result for a check that did not execute.

## Design exploration

- For a TryJuice design preview, use [`docs/TRYJUICE_WORKFLOW.md`](docs/TRYJUICE_WORKFLOW.md). The API key is the GitHub Repository Secret `JUICE_API_KEY`; do not search for it in files or print it.
- Before preparing another SHIFT CONTROL preview, read the current [owner design feedback](design/juice/OWNER_FEEDBACK_2026-12-05.md); do not implement it in the app until the owner approves a specific design.

## Product and release safeguards

- Keep financial calculations local; do not add an AI dependency, paid API or server to the calculation path. Preserve unknown values as unknown and keep money, hours, active work and slot duration semantically distinct.
- Do not alter application IDs, signing identity or existing data migrations without explicit product need and regression evidence. Never generate a replacement release key, commit a keystore/password, or publish signing material.
- Before any transfer APK work, run `python3 build.py --check-signing`. If this checkout has no key, recover the original from the owner's private Library using [the signing runbook](signing/README.md); a clean checkout is not proof the key was lost. Never create or copy a replacement key.
- Build an update against the authentic installed APK with `--previous-apk`; test in-place data preservation before delivery. A QA signer cannot update the installed app. Preserve the private signing source during cleanup.
- Do not make visual redesign changes without the owner's approval. Technical layout checks do not constitute visual approval; visual PASS requires owner review of real Android captures.
- Keep private user data out of logs and artifacts. Make project changes in this repository; keep local build outputs in ignored `build/`.

## Completion

Persist the exact commit, commands and observed results, remaining NOT RUN/BLOCKED checks, and next executable action. Continue immediately when work remains; the final response must deliver the actual accepted update or explain the genuinely exhausted blocker. Do not call the project or a release complete while required acceptance gates remain open.
