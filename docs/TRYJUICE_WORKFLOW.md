# TryJuice design previews

Use the isolated **Juice design preview** workflow for design exploration. It does not change application source or the release build.

## Secret and authorization

- The repository credential is GitHub Actions Repository Secret `JUICE_API_KEY`.
- The workflow passes it only as `Authorization: Bearer …` to the Juice API and Juice's documented stateless MCP endpoint. It does not use browser OAuth, print the value, write it to an artifact, or call billing/auto-reload endpoints.
- Never search checkouts for this credential or copy it to a file, prompt, screenshot, log, or artifact.
- REST preflight calls `GET https://api.tryjuice.ai/v1/me` and `GET https://api.tryjuice.ai/v1/models`. The documented `get_account` Juice MCP tool supplies the available-credit check. If a per-design estimate is exposed by the account or model response, the workflow checks the full three-design batch against it. Otherwise Juice's `POST /v1/generations` balance gate is authoritative: `402 INSUFFICIENT_FUNDS` returns `balance_usd` and `estimated_per_design_usd` without creating jobs. No balance is topped up automatically.

## Preview run

- Workflow: [`.github/workflows/juice-design.yml`](../.github/workflows/juice-design.yml)
- Generator and Playwright renderer: [`tools/juice_design_workflow.mjs`](../tools/juice_design_workflow.mjs)
- Prompt: [`design/juice/SHIFT_CONTROL_HOME_BRIEF.md`](../design/juice/SHIFT_CONTROL_HOME_BRIEF.md)
- Current owner feedback and the supplied screen references: [`design/juice/OWNER_FEEDBACK_2026-12-05.md`](../design/juice/OWNER_FEEDBACK_2026-12-05.md). Read this before preparing another preview; the current prompt is the last generated version, so update it only when the owner asks for another generation.
- It renders the existing Home screen at 390×844 and 360×800 using synthetic QA data. The 390×844 screenshot is attached as the reference image; no real user earnings are sent to Juice.
- It requests three directions in one generation batch, waits for completion, saves each returned HTML page byte-for-byte from `GET /v1/generations/{id}/html`, and screenshots each page with Playwright at both mobile sizes.
- The private GitHub Actions artifact contains the HTML pages, mobile screenshots, synthetic reference images, prompt and a sanitized summary. It is retained for seven days; no public share link is created.
- The workflow runs on a path-limited push to `feature/live-order-capture` and also declares `workflow_dispatch`. GitHub only offers manual dispatch after the workflow exists on the default branch. The first run should therefore be triggered by a commit touching one of the three path-filtered files on the working branch.
- Re-running the identical brief, model and 390×844 reference reuses the existing Juice batch and does not create another charge. Edit the brief when a new set of three directions is wanted; that is a new paid request when the account has enough credits.

## Secondary screens preview

- Use [`.github/workflows/juice-secondary-screens.yml`](../.github/workflows/juice-secondary-screens.yml) with [`design/juice/SECONDARY_SCREENS_BRIEF.md`](../design/juice/SECONDARY_SCREENS_BRIEF.md) for Settings, Forecast, Add Slot and Period.
- It creates three Juice design directions. Each returned HTML should contain four labelled screen sections; Playwright attempts to capture every section at 390×844 and 360×800. If a direction omits section markers, the artifact includes a full-page screenshot and a sanitized list of missing markers for review.
- The user screenshots arrive as chat attachments unavailable to the GitHub runner as local files. The brief records their visible hierarchy and styles, sends no reference image, and uses synthetic sample values only.
- A push commit marked `[secondary-screens]` skips the Home-preview job while the dedicated secondary-screen workflow runs, avoiding a duplicate paid batch. The Android emulator/build workflows do not run on this branch for these design-only paths.

## Official documentation

- [Quick start](https://tryjuice.ai/platform/docs/quick-start)
- [Generations and REST endpoints](https://tryjuice.ai/platform/docs/generations)
- [Agents, API-key use in headless CI, and `get_account`](https://tryjuice.ai/platform/docs/agents)
- [Juice skill](https://tryjuice.ai/platform/skills/juice/SKILL.md)
