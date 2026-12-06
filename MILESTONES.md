# 1.7.48 candidate and delivery status

| Gate | Status | Evidence / limitation |
| --- | --- | --- |
| Exact production base | Complete | Source is the descendant QA branch rooted at signed 1.7.47/code 61 commit `12027d1`; production files match that source. This does not start from remote 1.7.44. |
| Offline forecast, journal, calibration and diagnostics | Present in base | The 1.7.47 production WebView path contains the forecast engine, saved initial estimates and evaluations, bounded calibration and quality diagnostics. See [`docs/OFFLINE_ADAPTIVE_FORECAST.md`](docs/OFFLINE_ADAPTIVE_FORECAST.md). Available historical evidence is insufficient to certify target accuracy; no synthetic fixtures are used as accuracy evidence. |
| Slider persistence and capture lock behavior | Source and local regression pass; Android lifecycle acceptance pending | Fixes were introduced in `0192706`. The slider preference is covered by the Android UI matrix. M4 run [#47686022515](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47686022515) did not reach consent or screen-off: the Android 35 emulator never appeared on adb and timed out. |
| Version / package | Prepared | 1.7.48 / code 62, production applicationId `ru.courier.finance.transfer`. |
| Source regressions | Pass | `npm test` (330 JS tests), `python3 -m unittest discover -s tests -v` (129 Python tests), Python compile check, YAML parse, and `git diff --check` pass. These do not substitute for signed device acceptance. |
| Android CI at `6dd8d78` | Failed before emulator | [UI audit #47684986039](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47684986039) compiled a test-signed APK, then `tests/verify_native.py` failed because its host stub omitted `enqueueAfterStateChange`; the Android emulator job was skipped. The stub and a regression guard are fixed. [M4 run #47684986065](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47684986065) was cancelled by the later push before capture acceptance. |
| Android CI at `680480f` | Failed before emulator | [UI audit #47685533440](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47685533440) built the test-signed APK, then `NativeStateProbe` could not save the legacy fixture because `Unsafe.allocateInstance` leaves the `MainActivity` executor uninitialized. The probe now injects a synchronous executor. M4 run #47685533406 was cancelled before it exercised capture. |
| Android CI at `bd7e073` | Partial, native acceptance pending | UI audit [#47686022356](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47686022356) passed source tests, quality checks, native probe build, and candidate APK build; its Android 35 UI matrix is still running. M4 [#47686022515](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47686022515) passed parser/build checks, but the transfer package guard still expected 1.7.47/code 61 and failed; its screen-off step also failed because the emulator timed out before boot. Both issues have local fixes on the candidate branch; reruns are pending. |
| Candidate QA follow-up | Committed locally, not pushed | `b1a3f862` updates the M4 package/version guard to 1.7.48/code 62. `41de146f` builds a QA-signed 1.7.47/code 61 APK from exact source commit `12027d1` for the same-source update smoke and disables network for the Android UI matrix. This tests source/data compatibility with a QA signer; it is not evidence of original-signer update acceptance. |
| Original signer check and APK build | Blocked | `build.py --check-signing` reports the original production signing material is missing. The current managed environment reports no secrets; the Library item search requires OAuth, personal Pages search found no matching page, and the Adele computer is not selected. No key was searched in source, checkout, adjacent directories, or GitHub secrets. |
| Authentic previous APK | Blocked | No local 1.7.47 APK or signed 1.7.47 Actions artifact is available in this workspace. |
| Authentic previous APK | Blocked | No local 1.7.47 APK or signed 1.7.47 Actions artifact is available. |
| Android 35 in-place install and data checks | Blocked | CI can build isolated QA packages, but no authentic 1.7.47 binary or original key is available to run the required production-signer update. The local workspace has no Gradle executable, adb/platform-tools, sdkmanager, or emulator. Database/settings/journal retention across the production update, offline UI result, and real screen-lock acceptance are unproven. |
| Unapproved screen redesign | Kept separate | Preserved on a non-release WIP branch and excluded from this candidate. |

The branch `feature/offline-adaptive-forecast-1.7.48` is a source candidate, not a deliverable release. Do not mark the APK complete until the original signer, authentic 1.7.47 APK, and Android 35 acceptance environment are available.

---

# Live order capture milestones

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

## Offline order forecast checkpoint
- Restored the weighted CF candidate in the production forecast engine and added matched historical comparisons, guarded calibration and append-only issues/evaluations.
- Private archive processed: 68 dated records; strict evaluation has no eligible folds. The separately corroborated tier has two retrospective folds (CF MAE 2, prior baseline 3), not sufficient for activation or an accuracy claim. See [forecast evidence and limitations](docs/OFFLINE_ADAPTIVE_FORECAST.md).
- Android QA work is isolated from release signing. Real signed-update and physical WebView acceptance are open.
