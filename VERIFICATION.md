# Verification — current documentation review

Baseline `014f4851a6645a6cee7a48161895539b1d999294` (main, 2026-12-20). GitHub tree enumerated: 501 entries, non-truncated; retrieved 354 text files including 88 initial documentation/config files, each returned blob SHA matched inventory. Local reconstruction excludes binaries and submodules; this is a repository-wide text inventory and targeted review, not exhaustive line-by-line certification of every source or native behavior. No confidential signing archive or private dataset accessed.

| Check | Result | Scope |
|---|---|---|
| `python3 -m unittest discover -s tests -v` | PASS 185/185 | Local source snapshot Python contract/QA tests. |
| `python3 tools/generate_forecast_worker.py --check` | PASS | Generated worker unchanged. |
| `node --test tests/live-capture.test.mjs tests/offline-adaptive-forecast.test.mjs tests/forecast-import.test.mjs tests/slot-resume.test.mjs tests/slot-work.test.mjs tests/rhythm-constructor.test.mjs tests/preferences.test.mjs tests/forecast-finance-mutation.test.mjs tests/forecast-duration.test.mjs tests/duration-pointer.test.mjs` | PASS 77/77 | Targeted JS regression; synthetic fixture, no real-history accuracy claim. |
| `CHROME_PATH=/usr/bin/chromium npm test` | FAIL 355/359 | Four failures attributable to missing Chromium executable, @axe-core/playwright and two binary brand asset checks in text-only snapshot; not classified as product regressions. |
| `npm ci --ignore-scripts --offline` | BLOCKED | No cached appium-uiautomator2-driver 10.7.0 package; no unreviewed download/install. |
| Full Playwright / Android emulator / release signing | NOT RUN locally | Missing full checkout/tooling; no new publication. |
| GitHub #48160499431 | Historical unsigned gate SUCCESS | Tagged alpha source tested via corrected main workflow; production signing cancelled before steps. Not evidence of this docs branch or physical Android. |

All 354 locally reconstructed original text blobs also matched Git blob hashes. After applying documentation changes, reran Python 185/185, targeted JS 77/77 and worker freshness PASS. Checked new active Markdown relative link destinations against repository tree: zero missing (historical snapshot links reference original commit). Current review changes only Markdown; full previous release verification history is preserved in [archive](docs/archive/context-2026-12-20/VERIFICATION.md). Compare branch against base and check links, preserved signer rules, no code or version edits. Do not infer native/UI PASS from local contract tests.
