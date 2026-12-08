# Android production signing audit · 2.0.0-alpha.1

## Status

**Release BLOCKED; no APK has been published.** The unified workflow and owner setup scripts are implemented on `feature/offline-adaptive-forecast-1.7.48`. They are not yet on default branch `main`, and the protected GitHub environment could not be configured with this session's GitHub integration token. The production secret has not been tested inside Actions; its presence is unknown. A 403 while reading or managing secret settings is not evidence that the secret is absent.

## Audit findings

| Area | Finding |
| --- | --- |
| Latest original-signed package | 1.7.57 / code71, `ru.courier.finance.transfer`, exact source `8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac`, privately delivered APK SHA-256 `a977845e2909b54d2b06712009546df82fff4152a486df2ce6dcfa008873559b`. The owner previously confirmed 1.7.56/code70 installed. |
| Update evidence | Original-signed 1.7.53→1.7.57 in-place update retained package UID, installed APK SHA and saved backup bytes on offline Android 34. The latest 1.7.57 APK was delivered privately and is not in this checkout or a GitHub Release asset. Earlier 1.7.53 binary SHA-256: `f58fa614391434bdb81766b0bb171b4864bb35fe4765bca11315cbbb13a2b4bc`. |
| Original signer source | Owner's private Library archive `Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip`; member names `signing/courier-transfer.jks`, `signing/password.txt`; alias `courier-transfer`. The archive is not present in the checkout. |
| Pinned certificate | SHA-256 `eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1`, verified in prior production release evidence. |
| Existing build and signing | Existing Android UI/M4 workflows build QA or unsigned APKs. There was no production release workflow or published GitHub Release. `transfer` build type adds `.transfer` to base application ID `ru.courier.finance`; production ID is `ru.courier.finance.transfer`. Adele historically signed final APKs in an authorized local environment. The separate `android-qa.yml` had been running pinned 1.7.8/1.7.11 binaries on current PRs and failed at Home navigation; it is now manual-only, while `ui-audit.yml` remains the current-source Android gate. |
| Local signer probe | `python3 build.py --check-signing` reports missing local production signing files. This is expected in a fresh checkout and is not proof that the original key or an Actions secret is absent. |
| GitHub state | Repository default branch is `main`; authenticated `gh run list` shows successful Android UI audits for the 1.7.56 source but no production release workflow or GitHub Releases. The current connector reports admin/push permission, but environment creation returned HTTP403 `Resource not accessible by integration`; GET for `android-production-release` returned 404. Secret values were not read. |

## Implemented pipeline

- `.github/workflows/android-release.yml` separates a secret-free source/test/build job from a protected signing and publication job. It can be manually dispatched from `main`; the candidate tag must already point to reviewed `main` history. Prerelease tags cannot be published as stable releases.
- The protected job checks out signing tools from the default branch, decodes the environment secret only inside a single step, verifies the original alias/private key and pinned certificate, and signs the prebuilt APK. The build job never receives the production secret.
- The first release rebuilds exact latest original-signed source `8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac` as 1.7.57/code71 and signs that baseline with the original certificate. It then installs it and updates to 2.0.0-alpha.1/code72 with networking disabled. This checks exact source, package/version and same-certificate Android update compatibility; it is not a byte-for-byte comparison with the privately delivered APK. Later releases download the previous GitHub Release APK and require a strictly higher versionCode.
- A GitHub Release is created only after the package ID, `Steady Income` label, version metadata, v2/v3 signature, certificate fingerprint, zip alignment, offline install and data-retention checks pass. The unsigned input is a one-day Actions artifact subject to repository artifact access rules; it is never attached to a GitHub Release.
- `qa/transfer_upgrade_smoke.py` seeds isolated synthetic test state and verifies it survives the update, including preferences, one slot and forecast journal. This is a persistence test only; it does not claim retention of the owner's personal database or forecast-accuracy evidence.
- `tools/configure_android_release_environment.sh` creates a reviewer-protected, main-only Actions environment. `tools/configure_android_release_secret.sh` verifies the original key locally and pipes its base64 archive directly into `gh secret set`; it does not display or check in secret material.

## Version candidate

Source metadata is `2.0.0-alpha.1` / versionCode72. The application ID remains `ru.courier.finance.transfer`; code72 is above the latest original-signed 1.7.57/code71 package. Storage schema, launcher design, forecast behavior and internal screens are not changed by the version bump.

## Required owner action and remaining gates

The current GitHub integration cannot create deployment environments (HTTP403), and this workspace cannot access the private Library archive. The minimum owner action is to merge the reviewed source/workflow to `main`, then run both commands from a shell authenticated as `xxiamadelxx-blip`:

```sh
tools/configure_android_release_environment.sh
tools/configure_android_release_secret.sh /private/path/Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip
```

Afterward, tag the reviewed candidate commit `v2.0.0-alpha.1`, dispatch `android-release.yml` from `main`, and approve its protected environment deployment. Runtime secret detection, original-certificate signing, Android 35 update testing, and GitHub Release publication are **NOT RUN** until those steps are possible. If byte-for-byte validation against Adele's privately delivered 1.7.57 APK is required, the signed APK must be attached through an approved private workflow path; it is not currently a public release asset.

## Evidence discipline

No production APK SHA, GitHub Release URL, successful secret-runtime check, or 2.0.0-alpha.1 update-retention result is claimed by this audit. QA signatures and older releases do not stand in for the final candidate's production signature. No key was generated or copied into source control.
