---
name: ui-quality-audit
description: Audit and repair the Steady Income WebView UI while preserving its approved internal design, navigation, calculations, and user data.
---

# Steady Income UI quality audit

Use this workflow for every frontend or CSS change. Steady Income is the official app name; its approved internal SHIFT CONTROL interface remains the visual source of truth. Improve measured defects without redesigning it.

## Before changing code

1. Read `docs/PROJECT_CONTEXT.md`, `AGENTS.md`, the relevant acceptance notes, and the current source for the screen.
2. Record branch, source SHA, package/version metadata, and the working tree state. Keep existing user facts and settings isolated.
3. Inventory the route and its nested states from the actual UI and source. Include dialogs, expanded disclosures, empty/error states, keyboard states, and navigation back paths.
4. Reproduce each issue by interacting with the running app. Save a screenshot and the relevant geometry/accessibility evidence before changing source.
5. Inspect the screenshots visually. Screenshots that were merely written to disk do not count as reviewed.

## Browser and layout checks

- Run the real `web/` assets through `preview.mjs` and Playwright; do not replace the app screen with a separate demo page.
- Exercise controls through pointer/keyboard input. Do not call application handlers directly to claim interaction coverage.
- Cover mobile widths 320, 360, 393, 412, and 480 CSS px. Check both themes where the route supports them.
- For all important elements, record `getBoundingClientRect()` and relevant computed styles. Check document and component horizontal overflow.
- Use Axe on each important page and expanded/dialog state. Review violations and fix serious issues without hiding visible labels or changing product copy unnecessarily.
- Check the appropriate hit target against 48 CSS px in browser preview and 48 dp in Android XML. Keep browser CSS pixels and physical Android pixels distinct.
- Save screenshot artifacts for the route/state being reviewed. Use `pixelmatch` against a committed baseline for stable visual regions. Report the changed-pixel ratio.
- Never replace a baseline automatically just to make a test pass. Review the diff, identify its cause, and update a baseline only as part of an explicitly reviewed change.

## Android WebView checks

- Use the existing `.github/workflows/ui-audit.yml` for Android 35. Do not substitute browser tests for Android WebView or native evidence.
- Review the actual downloaded workflow artifacts: screenshots, UI matrix, accessibility XML, and independent gate results. Record the workflow run, source SHA, and artifact identifier.
- Treat system-font, keyboard, insets, TalkBack, update/signing, and production-data checks as separate gates. Mark each PASS, FAIL, BLOCKED, or NOT RUN.
- The `m4-offline-video-ocr.yml` workflow is not a UI-audit shortcut. Run it only when the task specifically includes capture/OCR lifecycle validation.
- Test production updates only with the original signer and authentic prior APK. A test signer can establish QA transfer behavior only.

## Repair loop

1. Add a focused regression that fails on the reproduced defect.
2. Make the smallest source change that preserves the approved design and business logic.
3. Re-run the focused Playwright/Axe/geometry check and visually inspect the after screenshot.
4. Run `npm test` and `python3 -m unittest discover -s tests -v`; run the Android UI workflow for Android-facing changes.
5. Review the complete diff and `git diff --check`; update the matrix and defect register with evidence.
6. Do not claim a screen, state, accessibility requirement, or release passed without current-source evidence.

## Required audit record

Maintain `docs/ui-audit/README.md` and the defect register next to it. The matrix must distinguish browser preview, Android WebView, visual review, accessibility automation, and native interaction. Include exact widths/themes, screenshot locations, test commands, source SHA, unresolved limits, and next unverified states. Keep private customer history and production exports out of evidence artifacts; use isolated synthetic data only for appearance and arithmetic tests.
