# Project context

## Working branch and release status
- Working branch: `refactor/deep-cleanup-20261104-recovered`; [draft PR #19](https://github.com/xxiamadelxx-blip/sending-couriers/pull/19). Do not merge or deliver an APK before full acceptance.
- Installed release: **1.7.36** (source `9e8e9e6`, code 50). Candidate: **1.7.37** (code 51), not released. Both use `ru.courier.finance.transfer` and the established signing certificate.
- [Architecture](ARCHITECTURE.md), [repo rules](../AGENTS.md), [audit and test evidence](REFACTOR_REMAINING_AUDIT.md). Historical context: [November](archive/REFACTOR_CHECKPOINTS_2026-11.md), [December checkpoint](archive/REFACTOR_CHECKPOINTS_2026-12-02.md).

## Current evidence
- The owner accepted the revised secondary screens (Period, Forecast and Add Slot) on 2026-12-03. Home was kept visually unchanged. [Android 35 UI audit](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47052138415) on `cc18ea3` also verified that switching apps retains the focused tax field, its selection and the keyboard.
- The [original-signer in-place test](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47084324753) verified the built `cc18ea3` candidate over the authentic released 1.7.36. A synthetic slot (4 h, 8 orders, 1,200 ₽), light theme and native JSON export survived. This proof refers to that binary, not a future build.
- The newer Home refactor in `30e765f` removes the cloned/intermediate DOM. Eight Chromium before/after screenshots (empty and populated, dark/light, 360/390 px) were byte-identical; 303 JS and 118 Python tests passed. [Native UI audit for this block](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47089744903) was started. Follow its conclusion, not the earlier binary.
- The [audit](REFACTOR_REMAINING_AUDIT.md#legacy-browser-scenario-triage) records ten historical browser files that also failed on 1.7.36. The dashboard/tariff/slot journey in `carousel-ui.test.mjs` now passes all four current width/theme combinations, including legacy history edit and pause preservation. This is coverage of the approved current UI, not a claim that the old layout on 1.7.36 matches the new one.

## Signing checkpoint
- The original private Library backup was fetched into a clean workspace and used to sign the existing unsigned 1.7.37 transfer APK. Android build-tools confirmed the same certificate and package as authentic 1.7.36, with versionCode 50 → 51. The unsigned APK was rejected. This is signature and package verification, not a new app build or emulator upgrade run.
- Use the [signing runbook](../signing/README.md) for private recovery and the `--previous-apk` gate before delivering another APK.

## Next pending item
- Recover remaining browser scenarios using current approved interactions and unchanged financial contracts; then finish the residual code audit and repeat package acceptance for the final exact candidate. Keep the approved visuals, main branch and release unchanged.

## Live capture checkpoint
- Working branch `feature/live-order-capture` builds on `fix/home-pace-slot-1.7.38`. The user-visible entry point is in saved slots. Existing video import remains available.
- [GitHub run 47571021602](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47571021602) passed JavaScript and Python regressions, Android unit tests and the unsigned transfer build on `26117be`. It did not launch Android or use installation credentials.
- No real Yandex Pro files or signed-in test device were available in the active environment. The original signer is accessible via the signing runbook; the previously delivered 1.7.38 is the comparison baseline, not a confirmed installation on the owner’s phone. See [live capture milestones](../MILESTONES.md) for the open device and signing gates.

- In 1.7.39 the floating timer opens compact pause/stop controls, not an expandable results panel. Manual stop opens in-app review; system stop keeps recoverable results without opening a window.

## Current offline forecast work
- The dedicated `qa/offline-forecast-android` branch shares one local count engine and append-only journal across the forecast UI and Android storage. See [audit, model contract, and real-history evidence](OFFLINE_ADAPTIVE_FORECAST.md) instead of applying older forecast reports as current behavior.
- Real accuracy and production-signed upgrade acceptance remain open. No missing working hours were imputed as verified facts.
- [Android 35 run 47590118172](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47590118172) passed the offline SQLite recovery and bundled WebView catch-up with the corrected fixture. The test did not use private history or a production-signed upgrade.
- Forecast Lab parity is a separate open gate: the offline archived-window baseline reproduced all examined fractional baselines, not all published centers. Do not equate the current 20/30/50 candidate with the original project.

- Signed 1.7.45 candidate (code 59) built from `22012d5cea86ef060a8672baeb9329649d1633d0`; authentic 1.7.44 and the candidate have the same application ID and production certificate. [Android 35 QA 47621163813](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47621163813) passed the offline journal and app-open check on the QA package. The isolated production-signer Android 34 UI test was blocked before upgrade by a system ANR opening the old APK. No production upgrade or delivery claimed.

- Follow-up on the same signed binaries: a disposable, offline Android 34 emulator accepted the real 1.7.44 → 1.7.45 in-place update and retained the app UID and every byte of the seeded private backup. The launcher accepted the new APK, but the WebView did not expose a populated UI during the test, so successful post-upgrade reading is unverified. Keep storage evidence separate from UI acceptance; the APK was not delivered.

### Pending offline forecast release: WebView recovery
- 1.7.45 remains unpublished: same-signer upgrade preserved the backup, but the stock WebView on the Android 14 test guest crashed twice. See [the forecast release evidence](OFFLINE_ADAPTIVE_FORECAST.md#android-14-renderer-failure-and-recovery-checkpoint).
- The follow-up stops the renderer crash from directly killing the activity. Do not equate this code change or a Chromium pass with a verified signed Android release.

## Planned Shift Control fixes (open)
- [ ] **Slot target slider:** Persist the last duration the user selected, independently of saved shifts and forecast inputs. Use 4 hours only when there is no saved selection. Accept when a non-default duration (e.g. 6 hours) and its matching order target survive leaving and reopening the screen and restarting the app.
- [ ] **Floating capture widget after screen lock:** If capture was active before the screen turned off, restore the widget on unlock without a manual restart and preserve captured orders. Never capture the lock screen or silently bypass a system-ended capture session; if Android revokes screen-capture permission, preserve the session data and surface the need to resume capture. Accept on Android with repeated screen-off/lock/unlock during a session, without lost or duplicated orders, and verify that manually stopped capture does not restart.
- [ ] **Codex design fixes:** The requested Codex design changes have not been identified yet. Locate the exact Codex thread, branch, or diff before listing or implementing them. Earlier UI audit items are not a substitute. Keep the two separate slider and capture-widget fixes above unchanged.

### 1.7.46 candidate: two targeted fixes, no redesign
- The slot target duration is now a separate local preference; invalid values fall back to 4 hours. The mobile Chromium reload regression reproduces the reset on the previous source and passes with 4.5 hours and a 10-order target on the new source.
- Turning off the screen no longer ends a still-valid capture session. The overlay and capture surface are hidden/detached while locked; a valid session can resume at unlock without clearing captured orders or undoing an explicit pause. A system-ended projection is not reused: newer Android releases can stop projection on lock, so the existing review keeps the saved cards and shows that a new consent is needed. The real Android lock/unlock and production-signed forecast acceptance gates remain open.
- No Codex design changes were approved or included. The two fixes do not alter forecast or financial formulas.

### 1.7.47 candidate: forecast correction and range help
- A same-weekday sample made entirely of reconstructed work durations no longer displaces a confirmed anchor. With three or more usable confirmed days the baseline uses those days; with fewer it may use explicitly eligible estimates at low weight. The model/cache versions were advanced to prevent reuse of a stale fitted artifact.
- The main forecast screen uses a trustworthy cumulative order count as of its recorded minute when the remaining working exposure can be derived. Otherwise it labels the result as a full-shift plan rather than a live forecast. The stored initial estimates and evaluations are not modified by the preview.
- Range help expands within the existing result card. It explains when reconstructed work durations and insufficient validation make the range wide, without artificially narrowing the bounds. Private real-backup and browser-layout checks are kept separate from Android release acceptance and from proof of future accuracy.
- Candidate `1.7.47` / code `61`, source `12027d1fdd59d32cff29ede4190443e61889cfef`, SHA-256 `6bcdcd787918ba9b2561053d67585c5ab8298a3622ae3649184ff2e57613806f`. Local assembly used the already-signed 1.7.46 native payload (verified byte-for-byte unchanged), replaced the exact web assets, updated only the two manifest version fields, and verified the established production signer. This is not a claimed successful fresh Gradle rebuild. The web payload passed an offline Chromium check on private real history with unchanged prior forecast values and visible range help at 320/360/390px. Archive and signing material remain private. Android device acceptance stays open; [Android CI](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47641353278) did not pass.
- Verified in an isolated offline Android 34 guest: authentic 1.7.44 → authentic 1.7.46 → exact signed 1.7.47 installed in place. The installed APK SHA-256 matched the delivered binary. The UID and every byte of the seeded real backup were unchanged after each update. This verifies installation/storage, not a successful forecast screen or widget lifecycle on Android.
- Investigated Android CI failures: the earlier M5 run generated its 33-order video on the same date as the 11-order dedup fixture, making the test sum unrelated inputs. CI now generates the video in a separate historical year; production data and dedup assertions are unchanged. The later 1.7.47 CI attempt failed during Gradle dependency resolution with Maven Central HTTP 429 before executing Android. Neither result was treated as successful Android acceptance.
- [Android 35 run 47652296642](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47652296642) passed at `0a0b814e738fe4403b9800dd1acec3ba49764414` after isolating fixture dates: offline import, reconciliation, restoration after app restart/reboot, WebView catch-up, and synthetic large-state transport. These fixtures did not validate the owner's backup or the exact signed APK's widget lifecycle.
