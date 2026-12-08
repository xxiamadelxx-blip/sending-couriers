# Android production signing and release

## Established signer

- Android transfer package: `ru.courier.finance.transfer` (Gradle base ID `ru.courier.finance` plus the `transfer` build-type suffix).
- Keystore alias: `courier-transfer`.
- Original signing source recorded by the owner: the private Library archive `Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip`; it contains `signing/courier-transfer.jks` and `signing/password.txt`.
- Original certificate SHA-256: `eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1`.
- Latest original-signed package: 1.7.57 / code 71, exact source commit `8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac`; APK SHA-256 `a977845e2909b54d2b06712009546df82fff4152a486df2ce6dcfa008873559b`. Adele delivered this package privately. The owner had previously confirmed 1.7.56 / code70 installed. The original-signer update 1.7.53 → 1.7.57 retained UID, installed SHA and saved backup bytes on offline Android 34. The exact 1.7.57 APK is not in this checkout or a GitHub Release, so the first centralized workflow rebuilds its exact source and signs it with the pinned original key for the 71→72 compatibility check; it does not claim byte-for-byte binary identity.

Historically, Actions built an unsigned transfer APK, and Adele used the private Library archive in an authorized local signing environment. The archive is not in this checkout. This release procedure moves access to an environment-scoped GitHub Actions secret; no Codex session or agent-local file is required for subsequent releases.

## Protected GitHub setup (owner, one time)

Use the repository owner's authorized GitHub CLI account. The environment API is not exposed to every GitHub integration token, so configure it only with an owner token or GitHub Settings UI.

1. From the repository checkout, run `tools/configure_android_release_environment.sh`. It creates `android-production-release`, requires the repository owner to approve each deployment, and restricts deployment refs to `main`. The same owner is allowed to approve their manually dispatched run.
2. Materialize the exact named original archive from the owner's private Library in an authorized local directory, outside the checkout. Run:

   ```sh
   tools/configure_android_release_secret.sh /private/path/Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip
   ```

   The helper makes a mode-0600 temporary copy, validates that the private key is usable and its certificate matches the pinned SHA-256, confirms that the GitHub environment has a required reviewer, base64-encodes directly into `gh secret set`, then removes the temporary copy. It never prints or writes the secret value to the repository. It refuses archives that exceed the GitHub Actions secret-size limit.

Do not paste the key, password or base64 into chat, a GitHub issue, a command-line argument, a repository file, an artifact, or a workflow log. Do not generate a key. The only required secret is the base64-encoded original archive named `STEADY_INCOME_SIGNING_ARCHIVE_B64` in the protected environment `android-production-release`.

If the helper reports an environment/API permission error, use **Settings → Environments** to create the same environment, select `xxiamadelxx-blip` as required reviewer, leave self-review allowed, and allow only `main`; then rerun the secret helper with an owner-authorized `gh` session. A 403 from a limited integration does not prove that the secret is absent.

## Run a release from any Codex session

The release workflow must first be merged into `main`. Merge the reviewed candidate source, create its source tag after that commit is on `main`, then dispatch from `main`. The workflow rejects tags outside reviewed default-branch history and rejects prerelease tags submitted as a stable release:

```sh
gh workflow run android-release.yml \
  --repo xxiamadelxx-blip/sending-couriers \
  --ref main \
  -f source_tag=v2.0.0-alpha.1 \
  -f prerelease=true
```

For `v2.0.0-alpha.1`, the first release bootstrap rebuilds exact source commit `8c76bcbf0b42d6c92f86518cd4b8aea2d0954bac` as version 1.7.57/code71, signs that baseline with the original key, then updates it to 2.0.0-alpha.1/code72. This is an exact-source, same-certificate Android update check; it is not a byte-for-byte comparison with the privately delivered APK. Later releases must pass `previous_release_tag=<latest-signed-release-tag>` and the workflow downloads that release's signed APK asset.

The build job has no production signing secret. It runs JavaScript, Python, Playwright and Android unit checks, builds an unsigned transfer APK from the requested tag, and uploads the unsigned input as a one-day Actions artifact subject to repository artifact access rules. A separate job runs on a fresh runner behind the protected environment, reads the secret at runtime, validates the original private key, checks package/version/signature, installs the owner-confirmed previous-version source build signed by that same key and updates it with networking disabled, checks retained test state, and only then creates a GitHub prerelease. It never attaches an unsigned APK to the GitHub Release.

For `2.0.0-alpha.1`, the expected package is `ru.courier.finance.transfer`, versionCode is 72 (above the latest original-signed 1.7.57/code71 package), and the displayed name is `Steady Income`. The release job verifies APK v2/v3 and the original certificate fingerprint; the emulator checks the 1.7.57/code71 → 2.0.0-alpha.1/code72 in-place installation and local test-state retention. The test records that its slot and forecast journal are synthetic; it does not claim real-user data or forecast-accuracy evidence. No release is complete until the GitHub Release contains the signed APK and matching `.sha256` file.

## Failure handling

- If the signing step reports `Original signing secret unavailable`, verify or add the value using the private Library archive and the owner-only helper above. Do not infer absence from `gh secret list` or a 403 response.
- If the certificate does not match the pinned digest or the private key cannot be unlocked, stop; use the exact original archive/password source. Never replace the key.
- If a later run cannot download the prior release asset, the owner must restore the signed APK asset to that GitHub Release; later runs do not silently fall back to an older binary.
- If the environment cannot be created or the secret cannot be set with this session's GitHub token, the minimum owner action is to run the two setup commands from an owner-authorized shell. No other user data or API credential is needed.
- If Android rejects installation, data-retention validation fails, versionCode is not greater, or a signature check fails, the workflow stops before GitHub Release creation.

## Local diagnostic only

`python3 build.py --check-signing --signing-archive /private/path/to/archive.zip` may be used in an explicitly authorized local signing environment. It proves only that the supplied archive contains a usable key with the expected certificate. It does not publish a release or replace the protected Actions gates. `--test-signing` is only for QA and cannot update a production installation.
