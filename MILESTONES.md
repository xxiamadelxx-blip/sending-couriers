# MILESTONES — autonomous update delivery

Current authority initialized 2026-12-06; historical evidence follows. Documentation-only change; no new tests or signer recovery claimed.

Remote base `55e750f220d9c302f7032512f28a669dc1499c0e` (1.7.44 / code 58). Local newer WIP may exist; reconcile rather than overwrite. Actual owner-installed version is UNKNOWN until authentic baseline is established.

| Stage | Status | Next action |
|---|---|---|
| R0 | ACTIVE | Verify checkout/local WIP and signer preflight now; retrieve authentic prior APK/metadata; fix version-sensitive gate drift with tests. |
| R1 | OPEN / current runtime not verified | Audit primary forecast call path, reuse any newer WIP; validate CF_BASELINE_DOW_HOUR, error log and calibration. |
| R2 | PARTIAL historical evidence | Native widget/real card QA and manual correction; verify current batch and fix remaining misses. |
| R3 | OPEN | Reproduce and correct slider and overflowing explanation on mobile; preserve approved UI. |
| R4 | BLOCKED until all required gates pass | Original key availability and actual upgrade baseline unverified in this documentation cycle; run fresh exact-SHA QA/build and true upgrade. |
| R5 | NOT DELIVERED | Provide actual signed installable APK only after gate. |

## Known infrastructure gaps
- docs/PROJECT_CONTEXT previously directed to old refactor branch; README had stale 1.7.36–1.7.37 status. Current branch is now explicit.
- .github/workflows/ui-audit.yml contains hardcoded candidate 1.7.44/code 58; qa/transfer_upgrade_smoke.py supported original release-pair enumeration ends at 1.7.44. These are future-update regressions: adapt checks to authenticated metadata/version pair with tests; do not disable assertions.
- Signing source recovery is documented, but no current-environment private-key usability test has been executed in this cycle. Do not assume a GitHub secret exists. Do not expose private archive/password. Missing access does not stop independent engineering.

## Next action upon «Продолжай работу»
1. Open current branch; inspect and preserve any local newer WIP. Read context/roadmap/release gate. Run signer preflight and locate authentic baseline early using runbook.
2. Reconcile current code and local candidate with acceptance; take first incomplete available forecast criterion and implement/test it. Continue widget, slider/layout and native QA without awaiting routine approval. Fix version-specific release check drift before next version build.
3. Run Gauntlet; record exact SHA/test evidence/blocker here each cycle; continue immediately until real signed update delivered or no independent executable path remains.

## Release ledger
Record only actual verified values (not secrets): candidate version/code, source SHA, unsigned/signed APK digest, authentic previous version/code, certificate match, native in-place upgrade/data proof, delivery link where access is appropriate, owner-confirmed installed status separately. Do not commit private user artifacts.
Current release: NOT ACCEPTED / NOT DELIVERED in this cycle.

## Historical milestones (partial evidence only)
| Stage | Status | Evidence or open gate |
| --- | --- | --- |
| Source audit | Complete | Evaluated the M7 projection prototype, existing Russian/English OCR, order parser, state bridge, forecast imports and transfer signing. |
| Saved-slot capture and review | Implemented | Android consent flow, bounded worker, overlay controls, local atomic draft, review and one WebView state commit. Existing video import remains available. |
| Unit regression | Passed | 308 JavaScript tests, 123 Python tests, Android transfer unit tests and two Chromium checks of Home and simulated bridge review. Fixtures include 55 distinct orders at the same time and duplicate reimport. |
| Unsigned Android build | Passed | [GitHub run 47571021602](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47571021602) on `26117be` built the transfer package with API 35. No signing key was generated. |
| Device and real cards | Pending | Requires real previously authorized Yandex Pro fixtures or a signed-in device, Android 14/15 consent and overlay flows, and recordings of count, time, duration, recovery, memory, battery and thermal results. |
| Original signing | Passed | 1.7.39/code 53 from `28b262c` built with the established signer. Android build-tools verified package and certificate against the owner-delivered 1.7.38/code 52. This is not a storage or install-test result. |
| Compact overlay regressions | Passed | 308 JS, 123 Python and 63 Android JVM tests passed on `28b262c`. New collapsed timer stays outside in-app review; end-to-end live cards remain pending. |

Screens with only a continuation and no repeated order identity cannot be safely joined to an earlier card. They must be shown again with the same visible order number or remain in review. Actual overlay behavior, capture availability in Yandex Pro, OCR accuracy, a 60-minute run, and resource measurements require a device and real fixtures. Browser results do not cover those gates.


## Focused OCR regression
- On four visually checked original order frames from two private Yandex Pro recordings, desktop Tesseract 5.5 with the pinned Russian/English models plus the production Java decision logic recovered exact order ID, start and completion in 4/4 cases (0/4 with the former full-frame auto/block passes). The samples were selected for missing fields, not for estimating whole-session accuracy. This is not a real-time capture or import acceptance run.
- Cropped retries keep the production confidence threshold and require a matching date. The last pending frame also uses the focused pass on Stop. The original videos, order IDs and addresses remain private.


## Dark-card fast path
- On the owner-supplied original dark screenshot, both the former desktop full-frame pass and the new inverted crop recovered the visible order number and both timestamps. The crop also recovered the visible total that the full-frame pass missed. Seven alternating desktop runs of the pinned OCR models measured median 0.177 s for the crop vs 0.633 s for the full frame. This measures OCR only, not Android capture latency or missed-frame frequency.
- Tested the polarity classifier on the supplied dark screenshot and five original light frames; the light OCR and video-import paths are unchanged. The new fast path requires a labelled total and the existing confidence/date guards, otherwise it runs the previous path.

### Sparse OCR total on dark cards
- On a second original dark screenshot, Tesseract emitted the left label, OCR noise, and the correct right-column amount in separate text lines. The original amount heuristic also excluded the row because it sat near the top of the crop. The sparse branch now matches the visible «Итого» row by OCR coordinates; the exact amount, order number and both timestamps were recovered on that screenshot. No private image or raw OCR is committed.
- This is a desktop OCR and production parser reproduction. The prior full-frame fallback recovered the number and times on this screenshot, so it does not establish why Android did not increment the live counter. Same-date and confidence gates, full-frame fallback and video import are unchanged.

### Live capture reliability batch (unreleased)
- Separate captured-frame ingestion and OCR with a three-frame waiting queue, acknowledge only verified writes, and drain before final review. Added a strictly row-anchored live amount and a last sparse retry for plausible light cards with incomplete detail. The video importer is unchanged.
- See [release scenarios and evidence](docs/LIVE_CAPTURE_ACCEPTANCE.md). Native live capture and in-place update are still open; do not treat a sample replay or unsigned build as acceptance.
