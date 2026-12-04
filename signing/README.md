# Transfer APK signing

When provisioned, the existing transfer-app signer is available in the private checkout at these paths:

- Keystore: `signing/courier-transfer.jks`
- Password file: `signing/password.txt`
- Alias: `courier-transfer`
- Certificate SHA-256: `eed086d5bdb63dd425494f3a585e90243224c0305eda4ff40845d7744f7a5ef1`

The keystore and password are local private files ignored by Git. Check these paths before reporting that the signing key is unavailable. Never commit, upload, print, or copy them into build artifacts. A fresh clone does not contain ignored files; do not assume any checkout is provisioned.

Build an update-compatible transfer APK with `python3 build.py --variant transferRelease`. This requires the existing key and stops if it is missing. `--test-signing` creates or reuses a separate QA-only signer under `signing/qa/`; APKs signed with it cannot update the installed production app.

The original keystore came from the private archive `Courier-Finance-Transfer-Signing-PRIVATE-2026-10-24.zip`; the key identity was verified against the established certificate fingerprint above.

To verify the production update independently of CI, run on a **fresh disposable Android emulator** with the authentic 1.7.36 APK and the signed candidate. The script verifies both packages, versions and original certificates before installing either APK, then checks that a synthetic record survives the update. Never run this with a production phone connected.

```sh
python3 qa/transfer_upgrade_smoke.py --old /private/Courier-1.7.36.apk \
  --new /private/Courier-1.7.37.apk --release-build-tools "$ANDROID_HOME/build-tools/35.0.0"
```
