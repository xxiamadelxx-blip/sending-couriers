# 1.7.37 refactor acceptance ledger

Released baseline: source `9e8e9e66b1ef1d4f4abb27be308ccf743430500c`, transfer package `ru.courier.finance.transfer`, version 1.7.36/code 50. Candidate: code 51, draft PR #19, not published. Later commits must not inherit package acceptance from an earlier product tree.

| Master-prompt gate | Evidence and disposition |
|---|---|
| 1. Context and decisions | README, AGENTS, Architecture and Project Context are canonical. October/November history and superseded checkpoint notes are not current instructions. The older 1.7.37 checkpoint reduced the four mandatory files from 192 lines/10,900 o200k tokens to 100 lines/2,385 (−78.1%); scope is these four files, not all documentation. |
| 2. Source audit | Review spans all 16 first-party ES modules and the Android app/OCR build source sets. Node module parser found 29 static import edges, no cycles, missing paths or disconnected modules from app/worker sources. Packaging, direct dependencies and repository scans are recorded in the historical audit. Historical advanced Forecast views have no entry in the public navigation; direct legacy test entry points and their models remain. They are not represented as a public current feature, nor deleted without proof that their contracts can be retired. |
| 3. Released behavior | Authentic APK fixture and version/signer are pinned; recovered browser comparisons use the same test runner and identical data on both source trees where the UI contract is shared. Some baseline evidence was recreated after earlier edits; do not describe it as a complete contemporaneous baseline. Preserve SQL files, bridge callbacks, local state schema, migration rules and permissions. |
| 4. Code changes | Split entry/forecast normalization, financial range preparation, native picker handling, XLSX and video stages. Daily totals use one grouped pass. Newer refactors render Home once (8 identical browser snapshots), skip an unnecessary cold worker with no history, and isolate OCR scan reversal state per frame without changing vote/support thresholds. Markdown now explains the actual hourly basis for recorded-slot cycle premiums; financial calculations are unchanged. |
| 5. Runtime regressions | The ten historical browser files were kept and exercised using current controls, not skipped. Historical Week/Accuracy/profile controls are not faked as reachable; their relevant model and persistence behavior is checked separately. Chromium 131: all 321 tests passed together, including the recovered fixtures; standard Node: 303; Python: 118. Android UI, OCR and real signed in-place upgrade still need final run results. |
| 6. Repository hygiene | Retired pager, calculator-specific CSS, unreachable Forecast teaser and two unused historical QA APKs were removed; fixtures consumed by QA remain. OCR test MP4 is debug-only. Staged signed package: all 31 web asset files match the tested product tree; all nine SQL files and the permission list match installed 1.7.36; no debug MP4, embedded APK, or signing files. Never publish signing material. |
| 7. Final acceptance | [Exact signed test for product `e7750ce`](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47094223409) is running. Final acceptance awaits screen/data/settings/export evidence, plus Android UI and OCR. Do not publish, merge or deliver as part of this test. |

Browser runner (optional Playwright install outside the application tree):

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core \
CHROME_PATH=/absolute/path/to/chromium \
node --test --test-concurrency 2 tests/*.test.mjs
```

Playwright/Chromium fixture output belongs in ignored `verification/`. Known historical diagnostics and the rationale for retiring old UI selectors are retained in [the checkpoint log](../REFACTOR_REMAINING_AUDIT.md#legacy-browser-scenario-triage).
