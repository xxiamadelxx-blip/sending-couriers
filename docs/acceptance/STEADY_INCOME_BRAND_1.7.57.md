# Steady Income brand update · 1.7.57

## Scope

- Android user-facing app label and share/export titles use `Steady Income` for every locale.
- Android launcher uses the inherited four-part metallic mark in adaptive square and round icons with separate background, foreground and monochrome resource, plus density fallbacks.
- Android 12+ uses the same metallic mark and graphite launch color.
- The WebView startup fallback shows the same mark over an offline textured portrait background with exactly two title lines: `Steady` and `Income`.
- There is no separate loading screen, progress bar, spinner, artificial timer or forced wait.
- Main screen, internal palette, navigation, calculations, forecasts, `applicationId`, SQLite schema, preferences, and user data remain unchanged.

## Candidate metadata

Version **1.7.57 / versionCode 71**; transfer `applicationId` remains `ru.courier.finance.transfer`. Candidate is based incrementally on 1.7.56/code70. Adele handles production signing and release. A QA signer cannot replace the original production certificate.

## Review evidence

- Brand sources and dimensions: [`design/branding/README.md`](../../design/branding/README.md).
- Browser preview screenshot: [`steady-income-launch-393-after.png`](../ui-audit/evidence/after/steady-income-launch-393-after.png).
- Local checks: `CHROME_PATH=/usr/bin/chromium npm test` passed 359 tests; `python3 -m unittest discover -s tests -v` passed 179; `npm run test:ui` passed all 12 Playwright UI cases. The focused launch spec measures 320, 360, 393, 412, and 480 CSS px, checks Axe, verifies the mark width and immediate replacement by Home.
- The Android 35 CI check captures five cold-start frames and the Android app drawer with the launcher label/icon, then reopens the app. It has not yet run on this source commit. Android runtime/signature/data-retention gates remain separate from browser results.
