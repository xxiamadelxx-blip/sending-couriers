# Live order capture: batch release gate

Treat a missed card as a regression fixture, not as a separate version. Keep owner recordings private. The capture remains local; a green count denotes a complete identified card saved in the capture journal, **not** a completed import. Only the explicit import action writes to the selected slot. Do not clear the installed app or replace its signer.

| Scenario | Expected behavior | Current evidence |
|---|---|---|
| Light and dark completed cards, long footer gaps, shifted details, two columns | Preserve order number and both explicit times. Read the actual «Итого» row; never substitute «Платная доставка». A partially visible or ambiguous field is not guessed. | Original light recordings and dark screenshot through desktop OCR and Android app's Java parser. Includes a light card with a dropped completion time and a tesseract-corrupted ruble glyph. |
| Scroll, list/detail transition, rating footer, timer ticks, rapid open/close | Do not accept a list as a card. Capture remains responsive while OCR is busy. No assumption that a card visible for less than the settle interval will be read. | Existing frame-gate and parser tests plus new bounded-queue JVM tests. Real window transitions and handset timing not yet verified. |
| More settled frames than OCR can process | Keep at most three waiting bitmaps, recycle oldest queued bitmap on overflow, retain the newest, and disclose dropped frames on the finished review. | JVM tests for normal order, overflow, and reactivation after the queue is empty. Android memory/thermal behavior not yet verified. |
| Revisit card, same-minute cards with different IDs, partial data, wrong slot date, cancelled order or contradictions | No duplicate credit. Never merge different identified orders or invent an acceptance time. The review stays separate from confirmed import. | Existing unit tests for data guards and import. |
| Slow storage, temporary write failure, repeated capture, Stop while OCR runs | Green count only after journal write and verification; a failed write gets one retry even with no new screen. On Stop, detach capture, drain the pending candidates and finalize the journal before opening review. | Existing ack unit tests and new queue unit tests. Device storage failure and stop/recovery still need native acceptance. |
| Initial consent denied, whole-screen vs one app, overlay partly covers card, rotation, pause/resume, lock, Android stop, session expiry/process restart | No background capture without consent; obey pause or OS stop. Recover already committed cards without unexpected import. Manual Stop opens review, system stop does not interrupt the active app. | Source review only for this batch's native lifecycle. |
| In-place upgrade and import | Authenticated original signer, saved slots/theme/settings survive; confirm the collected orders and only import on user action. Repeat import is idempotent. | Prior release and existing tests are not proof for this candidate. Live in-place data verification remains separate from signature verification. |

## Current batch evidence

Two original light recordings: 98 sampled settled frames (5 fps sampling before scene filtering), Tesseract 5.5 with pinned models and the production Java decision logic. Baseline had 35 complete distinct cards in that sample; the batch retained all 35 identities and improved one additional light card with an exact number/time pair/total. The prior parser selected the delivery fee instead of «Итого» on 24 of those frames. Each of the 24 label/value rows was checked visually; the new parser agrees on all 24. A separate original dark screenshot remained readable at 1280, 1608 and 2048 px. These are counts on the reviewed sample, not the capture rate of either entire recording.

Before publishing one update, verify on actual Android with a real multi-order Yandex Pro session: confirm per-card increments without duplicates, record misses and visible dwell time, test pause/Stop/background recovery, and verify in-place update with the preceding original signer. A build, a recording replay, or a simulated lifecycle is not a substitute for that gate.

## Forecast-input contract (1.7.44)

Confirmed live orders require their own ID, completed status and times, not payment. Repeated observations of one ID count once. Distinct order IDs with identical timestamps remain separate; busy minutes are the union of the accepted-to-completed intervals. Missing or conflicting payment remains unknown. Observed orders are not proof of total online time, idle time, or unavailability outside the observed intervals. No migration of old payments, slots, or forecast records.

## Dark cards with displaced details (unreleased follow-up)

Two further original screenshots were reported as missed in a live session. Locally, one consistently failed the narrow inverted OCR at 1280/1608/2048 px because the completion row was too near the crop edge; at 1608 px it also lost the order number. A wider inverted retry on the same frame returned the exact number and both times at all three scales and passed the normal confidence, status, date and conflict checks. The new retry runs only when the narrow pass fails. Two other original dark cards still passed the narrow path unchanged at all three scales, including the other reported screenshot.

The previous whole-frame fallback also read the two new static screenshots locally. This explains a fast-path failure, not either counter miss in a real Android session. Desktop OCR medians (five runs, pinned models, original screenshot at 1608 px): 0.284 s narrow, 0.337 s wider, 0.720 s whole frame. These are OCR measurements only; none is a handset latency measurement. Keep the two original screenshots private.

## Manual review after Stop (unreleased)

An incomplete, editable row offers **Дополнить**. Existing number and times are prefilled. If no row was captured, **Добавить заказ вручную** opens the same form. A new order requires explicit completed-status confirmation. The end may be on the next day only when selected. Wrong slot dates and cancelled captures cannot be converted into completed orders through correction.

Saving verifies the updated local journal, not the forecast database. The separate **Импортировать** action preserves normal ID matching and duplicate rules; when some rows still require review, the journal remains open for later corrections. The editor does not ask for payment data, and a disputed or mismatched payment is not inherited. Manually entered timing is labeled with manual provenance. No source frames or other captured data are transmitted.

Regression commands: `npm test`, `python3 -m unittest discover -s tests -v`, `node --test tests/live-capture-review-ui.test.mjs` (mobile Chromium with an isolated bridge double). The browser run does not establish Android storage or native capture behavior.
