# Residual refactor audit

> Historical checkpoint log. Statements such as “current”, “pending” and PASS refer only to the named revision or run, not the current release candidate. See the [current context](PROJECT_CONTEXT.md) and [acceptance ledger](acceptance/REFACTOR_ACCEPTANCE_2026-12-03.md).

Scope: baseline `4a4efc0`, active Android/Gradle source sets, dependencies and build paths; tracked web modules, test entry points, generated worker and legacy QA artifacts. Items are not marked closed based on static inspection alone.

| Area | Finding and evidence | Disposition |
|---|---|---|
| APK packaging | `stageCourierAssets` copied an optional synthetic MP4 into the **main** assets used by every variant. Only `M4DeviceProbeActivity`, in the debug source set, reads the MP4. | Moved the fixture to debug assets. Added ZIP-content checks for debug, installable QA and transfer packages. [M4 CI](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46935497636) verified all three APK variants and offline OCR on synthetic input. |
| Build dependencies | WorkManager is imported by forecast and video workers; Tess4Android is used by `TesseractOcrEngine`; JUnit is used by parser/model unit tests. Node's default suite needs no repository npm dependencies. | Keep these dependencies. No verified unused dependency in the direct manifest. |
| Tracked legacy QA | `emulator_smoke.py` opens 1.7.8 and 1.7.11; older APKs and one-off QA scripts remain in the tree. Some are referenced by historical reports or only by a standalone harness. | Removed 1.7.9 and 1.7.10 from the active tree after tracing references; preserved exact historical links below. Retain the three APKs referenced by executable QA. |
| Browser QA provisioning and branding | Thirteen browser scenarios used hard-coded external paths. The old branding test expected a duplicate native overlay which commit `43847f1` intentionally removed. | Browser tests now share one runtime configuration. The Android 12 splash/system mark, web artwork and no-second-overlay assertions run in `npm test`. Runtime/UI findings are below. |
| Existing OCR reversal | The previous attempt to refactor `discardScanReversals` was reverted after repeated parser-test failures. | Deferred pending a causally explained fixture. Keep the known-working parser behavior. |
| Release baseline | The owner installed **1.7.36**. An older emulator run used test-signed 1.7.35 and did not certify the owner's update. | Prepared candidate 1.7.37/code 51. CI rebuilds the historical 1.7.36 source with a QA key; original-signer acceptance remains open. |

The active context now points to historical evidence rather than repeating it. Preserve the previous checkpoint in the archive and keep production signing material out of Git.


## Reproducing browser checks

With `playwright-core` installed locally, run `node --test --test-concurrency 3 tests/*.test.mjs` in a temporary checkout. Tests generate screenshots and JSON in `verification/`. Use `PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core` to point to a provisioned Playwright installation, and `CHROME_PATH=/absolute/path/to/chromium` for a preinstalled Chromium binary. Without `CHROME_PATH`, Playwright selects its installed browser. The default `npm test` stays dependency-free.

Verified on Chromium 131: the candidate all-files run reached page-level checks and reported 300 passes and 13 failing browser files, rather than failing to start Chromium. The failures include an out-of-tree weather fixture, outdated selectors, and unmet layout/state assertions. With the same browser runtime and runner, the identical 13 browser files failed on the pre-candidate tree `a466a28`; only the intentional splash assertion differed (299 passes / 14 failures before this batch). These are not new failures from 1.7.37. Do not treat all as stale: check the approved UX before rewriting expectations. No production UI was altered for this batch.

## Candidate verification on the installed-release baseline

The historical repo source `9e8e9e6` is the input to the released transfer APK. Its archived CI output, signed locally with the existing certificate, matched the previously recorded 1.7.36 release SHA-256 `7feabe2910b86b34afc7b2970dd44cb129016f05eab9c72c5bab63071c9b93a7` byte for byte. The original signer and the verified package `ru.courier.finance.transfer` also match the locally built 1.7.37/code 51 candidate. This is signature and package verification, not yet an installation or data-retention result.

For product tree `a67fb36`: `npm test` 299/299; Python 102/102; Android unit tests 60/60; Gradle transfer build and lint succeeded. All 31 packaged web assets match Git byte-for-byte, and the transfer APK contains no synthetic OCR video. Critical financial mutations: 28/28 and 9/10, both above the 85% threshold.

Measured against 1.7.36 source with identical no-coverage analyzer settings: cyclomatic complexity of `normalizeDay` 55 → 16, `normalizeForecast` 51 → 3, `normalizeEntry` 29 → 11, `VideoImportProcessor.processFile` 21 → 4. These report complexity of the named entry points, not whole modules; some branching moved into focused helpers. The native duplicate-form detector flagged one exact pair of file-picker blocks in the older source and none in the candidate at the same settings. This does not claim zero duplication in other languages or at other thresholds.

The installed artifact predates the separate shadowed-gold secondary screen and period payout presentation commits (`364d5c6`, `be5aef1`) already in the carried branch. Do not equate every branch-to-old-APK visual difference with this refactor. Compare against the agreed secondary-screen references before release; this candidate batch only changes displayed version metadata, build/QA plumbing and test expectations.


## Historical APK cleanup

No checked-in executable or workflow referenced the 1.7.9 or 1.7.10 binaries. Removed these two archives from the active tree without rewriting Git history. Exact bytes remain available at [1.7.9](https://github.com/xxiamadelxx-blip/sending-couriers/blob/3a577d9af9f2f28c1a371986cb09240babcca8aa/qa/Courier-Finance-1.7.9.apk) and [1.7.10](https://github.com/xxiamadelxx-blip/sending-couriers/blob/5eeca0db5aba12ea267e2b55922831d35ad7b525/qa/Courier-Finance-1.7.10.apk); the 1.7.10 acceptance record now links directly to the pinned file. Leave 1.7.8, 1.7.11 and the worker probe binary in place because executable QA still opens them.

## Browser and emulator follow-up

With the same Chromium configuration, all 13 original browser failures also reproduced against the exact released 1.7.36 source (`9e8e9e6`), at the same first failing assertions or selectors. Three cases were rebuilt around current behavior and now pass without application changes:

- Weather uses a deterministic synthetic provider response. The test verifies explicit city entry, three temperatures, and a 6.5/14 hour plan that does not rewrite recorded work or morning snapshots.
- Legacy edit follows the existing period picker. On 360/390 dp, editing money retains legacy hours and notes; manually correcting time still survives reload.
- Forecast reports and video buttons must actually receive a tap above the sticky navigation after scrolling. The old above-the-fold geometry check assumed the unscrolled position and already failed on 1.7.36. The updated check covers 360/390 dp and both themes, while retaining model, import and plan persistence assertions.

The remaining ten old browser scenarios are not treated as passing or deleted. Four fixed-October fixtures now pin their clock, exposing the same old assertions on candidate and released 1.7.36: `interaction-ui` 2,410 vs 2,400 ₽, `payment-theme-ui` 3,460 vs 3,660 ₽, `payout-theme-ui` 48 vs 44 CSS px, and `premium-ui` 1.22 vs 1.217 orders/h. Validate business expectations separately; do not alter formulas just to turn old assertions green. The other six first fail on no-longer-rendered summary/period or advanced forecast elements (`carousel-ui`, `forecast-intervals-ui`, `forecast-sliders-ui`, `forecast-ui`, `navigation-layout`, and `ui`); re-baseline against approved current screens, not by accepting any output.

Candidate [M4 run 46949750529](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46949750529) passed package isolation, local OCR and its initial write/recreation checks. It did **not** finish the restart phase: the Android launcher displayed a second Quickstep ANR over the relaunched probe. The runner now handles that precise system dialog at every polling phase, discards stale XML and still requires the correct probe Activity screen for each success. Three shell-level tests exercise recovery, wrong package/failure/blank snapshots, and stale-dump rejection. Fresh real-emulator CI is required to verify the complete M4/M6 sequence.

## Device and browser evidence on `f21785d`

- [M4/M6 on Android 35](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46953265907) is green. The probe actually displayed PASS for video import and forecast write, amount-independent time persistence, continuous two-slot import, Activity recreation and force-stop/relaunch. It also passed the no-network, process-death, device-reboot and app-open catch-up scenarios. This supersedes the earlier interrupted emulator result; the fixture is synthetic.
- The [separate Android 35 smoke workflow](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46953281140) is green. That workflow runs historical-APK navigation, XLSX import and backup/restore gates; it does not certify the owner's 1.7.36 → 1.7.37 update.
- Adjusting only the first stale assertions in temporary browser copies exposed four further failures identical in the exact 1.7.36 APK's extracted web assets and in the candidate: overview ordering/34 px rather than 44 px, the tariff options collapsed behind “Остальные условия”, the payout status color, and a missing old overview-action element. The financial baseline assertions are specific: 2,410 ₽ = (3,600 + 10) − 1,200 and 3,460 ₽ = 3,600 + 10 + 50 − 77 − 123. A 48 px theme control and 1.22 displayed pace are observed even on the shipped baseline. No historical test was silently declared green.
- On both baseline and candidate, the new `tariff-settings-ui.test.mjs` passed at 360 and 390 CSS px: edits all seven tariff parameters via current UI, previews exact deducted income, handles invalid rate and write rejection, preserves previous and future effective-date tariffs and recorded work, and reapplies a saved theme on reload. It leaves files under `verification/` untouched.
- No tracked keystore, password file, private-key file or `.env` file was found in the candidate tree. The three remaining tracked APKs are consumed by existing QA.
- Chromium 131 / Playwright Core 1.49.1 verified four current browser suites together: tariff settings, weather/plan, legacy editing and scrollable import controls. As older Playwright can implement `waitForFunction` with in-page eval, the edited suites poll explicit evaluated functions; product CSP is unmodified.
- Original-signer transfer on Android 34 software emulation: Android booted, the package manager stayed ready, and the initial APK installed successfully. The process did not reach data entry: the first launch was covered by the system “Quickstep isn't responding” dialog. The test runner previously selected “Close app” before “Wait”, restarting the launcher. New recovery selects only the exact Android system launcher Wait button, and longer home waits are opt-in for software emulation. Two tests cover matching and rejecting other dialogs. This is a harness retry, not a transfer pass.
## Reproducible context-size comparison

Baseline: source `9e8e9e66b1ef1d4f4abb27be308ccf743430500c` of the installed 1.7.36. Candidate: `3fe8f195e69d2c979fa0685788fc29f651ca75d1`. Fixed scope: `AGENTS.md`, `README.md`, `docs/PROJECT_CONTEXT.md`, and `docs/FORECAST_CONTEXT.md`. These are the project-level and forecast entry-point context files, not all documentation; the new context file is counted as zero only in the baseline because that path did not yet exist.

| Same paths at each source | Lines | Whitespace-delimited words | UTF-8 bytes |
|---|---:|---:|---:|
| Installed 1.7.36 source | 219 | 5,645 | 70,582 |
| 1.7.37 candidate source | 111 | 1,667 | 18,249 |

This is 70.5% fewer words and 74.1% fewer bytes in the selected onboarding/context files. Reproduce with `git show <sha>:<path>` and `wc -l -w -c` on each blob. A separate count on the same blobs with `tiktoken==0.12.0`, summing `encode_ordinary` per file, measured 12,526 → 3,571 tokens (−71.49%) with `o200k_base` and 17,818 → 4,574 (−74.33%) with `cl100k_base`. These are two explicit tokenizer measurements, not model usage billing. This does not claim that all documentation shrank or that the unpinned figures in the November notes have been reconstructed. Historical details remain in `docs/archive/`.

## Source-built Android 35 verification

[Branch run 46953265720](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46953265720) at `f21785d6b469491c3c405532d372d46f992c86e7`: all six gates PASS (UI matrix, action layout, field labels, XLSX import, large-font form, upgrade). The migration gate used a temporary QA signer and exact 1.7.36/1.7.37 source versions, not the owner's APK pair. [PR run 46953281019](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46953281019) also passed. The follow-up `3fe8f195` only changes QA and this audit process, not app source.

[Follow-up run 46962858828](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46962858828) reached D8 dependency dexing but failed with `OutOfMemoryError: Java heap space` while building the isolated QA APK. The application source was unchanged. Gradle now requests a bounded 2 GiB heap for clean builds; verify a fresh source build rather than relying on an already warmed runner.

At `32c13bf9`, the [push UI run 46963504078](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46963504078) did pass both clean Gradle APK build steps, but the emulator UI matrix and QA-signed upgrade stopped at theme confirmation and slot field lookup, respectively. Their attached XML shows the system Quickstep ANR covering each screen; the home and first slot form had already appeared in the upgrade flow. Recover from the exact system launcher dialog at every fresh XML snapshot, not only while waiting for Home, and keep the original theme, form, slot and backup assertions unchanged.

## Exact production-signer package upgrade on Android 34

A disposable Android 34 emulator installed the recovered, byte-exact existing 1.7.36/code 50 APK, then accepted `adb install --no-streaming -r` with the original-signed 1.7.37/code 51 candidate. Both package IDs were `ru.courier.finance.transfer`, both certificates matched the existing signer, and Package Manager returned `Success`. The app UID was unchanged. For this **storage-only** probe, a synthetic slot (4 hours, 8 orders, 1,200 ₽) was seeded directly in the older build's authoritative SharedPreferences rather than entered through the screen. The before/after XML matched byte for byte (SHA-256 `2e44a6471c65025c4dd840c36df99dbc8e807a5a2ea703a267a0a4da288a440e`); the same one slot parsed after update.

- Existing 1.7.36 SHA-256: `7feabe2910b86b34afc7b2970dd44cb129016f05eab9c72c5bab63071c9b93a7`.
- Tested 1.7.37 SHA-256: `5f2a221e8e53e25f6e8467c6a4f565ca827618e9c8cda905dea16f3599328be6` (exact unsigned CI package from `f21785d`, originally signed here with the same established certificate; no private key in Git or CI).
- **Full original-signer UI and backup flow: BLOCKED, not PASS.** On software-emulated Android 34, the original app's Activity was launched but system/system-UI ANRs and a stock WebView renderer failure stopped UI automation before synthetic entry. Lower pixel density with the same dp width reproduced the system obstruction. Separately, a source-built Android 35 run with the QA signer did enter and export the slot across the update. That is functional evidence but not a single end-to-end pass on the signed pair above. No real user data was used.
- Owner visual review and a private real video were not exercised in these checks. No release was published.

## Latest independent checks

- The [branch Android 35 run](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46972686878) passed all six runtime gates, including the upgrade with the QA signer. [M4/M6](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46972686851) passed on the same head.
- The [historical APK smoke run](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46972698674) passed navigation and XLSX import but did **not** enter its Android Auto Backup pass. In its failure XML Android shows “android.process.media keeps stopping”; the preceding DocumentsUI XML shows the JSON backup destination. This run is an infrastructure-blocked backup check, not a backup pass or an app regression.
- Chromium on web assets extracted from the exact 1.7.36 release and on the candidate passed the same JSON backup round trip: export, cancel without writes, restore, idempotent re-import, unsupported schema rejection without writes, and persistence after reload. This covers the recovered backup portion of the old `ui` suite, not its other scenarios or Android Auto Backup.
- Removed two stale .gitignore exceptions for retired QA APKs 1.7.9 and 1.7.10. `git check-ignore --no-index` confirms those paths are ignored while the active 1.7.8 and 1.7.11 fixtures remain exempt.

## Period ledger data passes

The Period ledger, History, and Markdown report each requested daily totals by repeatedly filtering all historical records. They now group the requested dates in one pass, then call the same per-day calculator with the matching rows. No UI, formula, schema, output order, or money rounding change is intended. Differential unit coverage verifies day order, two slots, unknown vs zero, no-record days, and kopeck sums. On 5,000 synthetic slots and 14 selected dates, batched totals matched the original point calculations; median over 31 locally alternating samples (20 calls each) was approximately 1.04 → 0.31 ms per calculation on the cloud PC. This is a calculation microbenchmark, not a measured frame-time or phone result. Candidate: 300 JavaScript tests and five targeted Chromium suites pass; a fresh Android build and original-signed acceptance of this code are required.

## Retired pager module

`web/pager.mjs` scored CC 19 in the quality report but had no import, script URL, test, or runtime caller in the active repository. Matching bytes remain in historical APK fixtures; those binaries are untouched. Both build paths copied it only because they stage the entire web directory. The old carousel browser file still checks a different historical UI shape, not a call to this orphaned module. Removed the module and its exclusive CSS, leaving the other selectors in shared rules intact. With the same candidate source and only CSS changed, 16 Chromium screenshot pairs (Home, Period, History, Settings; 360 and 390 CSS px; both themes) were byte-identical. All 300 JS, 111 Python, and five targeted browser suites passed. Current installable Android build and final visual acceptance remain separate gates.

## Emulator snapshot reliability

In both [branch 46981894666](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46981894666) and [PR 46981907339](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46981907339), five gates passed, including the QA-signer upgrade. Large-font form was blocked in its saved-slot verification: UiAutomator did not write the requested fresh XML file at 200% font and the output was exactly `cat: /sdcard/window.xml: No such file or directory`. The QA reader now retries only an absent/empty fresh dump bounded to four attempts, keeping diagnostics; it still fails malformed non-hierarchy data and requires the same saved-slot assertions. The independent historical APK [smoke run 46981907089](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/46981907089) passed Android Auto Backup after reinstall; this is not original-signer acceptance of the current APK.

## Legacy browser scenario triage

The original failing suites remain in the tree. A targeted replacement means the indicated current contract was rechecked, not that every old assertion passed.

| Historical scenario | First differing expectation on released 1.7.36 too | Current contract / remaining scope |
|---|---|---|
| `interaction-ui` | 2,400 ₽ base deficit; shipped formula includes 10 ₽ tips. Later checks assumed old card sizing and calculator access. | Current test covers silent startup, sound/vibration, rollback and separate financial fixtures. The standalone calculator and manual-inset controls were absent from both shipped and candidate HTML; they were not removed by this refactor. |
| `payment-theme-ui` | 3,660 ₽ gross ignored 77 ₽ tax and 123 ₽ park commission. | `tariff-settings-ui` covers the documented 3,460 ₽, dated tariffs, rollback, persistence and all seven validated inputs. |
| `payout-theme-ui` | 44 px toggle and old risk colors; released toggle was 48 px. | Keep payout-risk model tests, current theme and export checks. Historical visual assertions are not a sign-off. |
| `premium-ui` | 1.217 pace vs 1.22 displayed and old overview action selectors. | `premium-payout-ui` covers current cutoff/premiums/help; preserved separate pure and source tests for legacy cycle rules. |
| `carousel-ui` | Historical overview/card layout. | Current Home intentionally uses `home-stack`; removed orphan pager only, 16 browser snapshot pairs unchanged. |
| `forecast-intervals-ui` | Old Today/Week interval controls no longer on the public forecast screen. | Current plan rejects over-slot time; legacy work interval parsing remains covered by model and slot tests. |
| `forecast-sliders-ui` | Obsolete advanced plan labels/results and Week controls. | Current 30-minute controls, exact text input, persistence and invalid-plan rollback stay covered; historical routes not called by current navigation. |
| `forecast-ui` | Earlier top-level forecast action, details/tabs, profiles and model markers. | Current forecast uses bottom navigation and simplified screen; existing XLSX/JSON and video capabilities retained/tested. |
| `navigation-layout` | Historical Home elements and Week navigation. | Current six native UI gates and browser comparisons cover current layouts; final Android acceptance open. |
| `ui` | Old Home add/day entry path. | Recovered backup/restore/unsupported schema and legacy edit checks; not a pass of all historical UI subcases. |

The accepted simple forecast has only two duration controls, results, period facts and import actions. The shipped 1.7.36 assets already register the simple route and use different labels; neither shipped nor candidate simple entry links to the old Today-plan/Week/Accuracy/data routes. Those implementations and the data model have not been deleted or re-enabled. Rechecked invalid active time greater than the full slot, blocked exit from invalid draft, recovery with a corrected value, and preservation of plan, facts and morning snapshots. The same browser flow passed in 1.7.36 with its historical label selectors.

Static module inventory at `d7bd8c` (Node's module parser, not string-counted imports): 15 first-party web modules and 28 static edges reach from `app.mjs` or the worker source entry, no unresolved edges, static cycles, or dynamic imports in those production modules. This is not a claim that every route or Java method in those modules is reachable.

## Settings and original-signer acceptance

The revised Chromium settings regression passed at 360 and 390 CSS px on web assets extracted independently from the exact published 1.7.36 and the original-signed candidate built from `d7bd8c`. Both started without tap feedback, honored disabled sound and haptics, rejected a failed preference write without changing durable settings, and reloaded the saved controls. This does not claim haptic hardware or Android upgrade coverage. The updated native transfer test independently requires a non-default light theme before the in-place update, then checks the theme on-screen and in the native JSON export alongside the slot. Compilation and the Python suite passed; native execution is a separate gate.

## Retired calculator styles

Neither the shipped 1.7.36 web assets nor the current app exposes the old standalone calculator screen or renders its old selectors. Commit `abff629` removes its exclusive CSS, removes only calculator selectors from three mixed active rules, and drops the unused tap exclusion. The public icon inventory and all financial calculations remain intact. Twenty-four full-page Chromium screenshot pairs (Home, Period, History, Settings, Forecast and Slot; 360/390 CSS px; both themes) were byte-identical after the forecast worker settled. JavaScript 300/300, Python 114/114 and all five targeted browser suites passed against the changed tree. Android/package results tied to `d7bd8c` still refer to the prior source and must not be relabeled as testing this commit.

Current measured four-file onboarding scope: `README.md`, `AGENTS.md`, `docs/PROJECT_CONTEXT.md`, `docs/FORECAST_CONTEXT.md` (an absent file contributes zero). Released source `9e8e9e6` → `2d769b5` is 219 → 107 lines, 70,582 → 18,243 bytes and 12,526 → 3,523 o200k tokens (−71.87%). This does not claim a reduction for archived evidence or the entire repository.

## Android lost-input diagnosis after the final source cleanup

[8cb branch UI run](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000885980), diagnostics artifact 15669938862: the JSON preview stayed in Android DocumentsUI with the same fixture visible, and the upgrade test lost text in the released build's focused orders field before it installed the candidate. Both captures show the Android Quickstep ANR. The harness now retries a lost value or selection at most once only after the exact launcher dialog was observed and the same form/row is still present. A wrong value, wrong picker, or missing dialog still fails. The original slot, preview, export and settings assertions remain mandatory. All 116 Python regressions passed locally; new real device evidence is required.

## Exact released-package upgrade: PASS

[Run 47009699863](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47009699863), job 143924047539, verified the exact release `1.7.36` (code 50) and candidate `1.7.37` (code 51; product source `8cb56e8`) SHA-256 in the same accelerated Android 35 job. Package and original signing certificate were verified before installing. The test switched from dark to light on the released build, created one slot through the visible form (4 h, 8 orders, 1,200 ₽), updated in place, verified the theme and slot on-screen, and checked all four fields in the native DocumentsUI JSON export. Synthetic evidence only: artifact 15673409217. No user data or working phone was used. The earlier [startup-only attempt](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47009204818) matched both APK hashes but failed before installation because the action split the command; it is not a product failure or a pass.

The [independent Android UI matrix](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000891355) passed six gates (including 200% font, XLSX and its separate QA-signer upgrade). Its merge tree is byte-identical to `8cb56e8`; it is not a substitute for original signing. The [M4/M6 build and synthetic offline video checks](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000885872) and [independent XLSX/Auto Backup smoke](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000891385) are green. Owner review of real Android captures is still pending. The one-time test workflow, its helper and the encrypted test envelope were removed from the active branch; the CI results are retained in history. No update, merge or release has been delivered.

## Historical zero-reward navigation

[Post-cleanup smoke 47010413511](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47010413511) used the fixed historical APK. The form XML shows reward 0, but the purported history XML was still Period, and its accompanying system capture shows the Quickstep ANR. The [previous passing historical run](https://github.com/xxiamadelxx-blip/sending-couriers/actions/runs/47000891385) shows `История` and the specific `Вознаграждение 0 ₽` row. The test now confirms actual History navigation, retries once only under the observed system dialog and same Period action, and requires zero on the reward row (not zero tips or a different screen). The oracle rejected the interrupted capture and accepted the saved historical capture; 118 Python and 300 JavaScript tests passed. This is a test-harness change only; a fresh historical smoke is required.
