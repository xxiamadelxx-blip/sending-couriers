#!/usr/bin/env bash
# One-time owner setup. Pipes the validated original archive directly to gh;
# never prints or writes the base64 secret into the checkout.
set -euo pipefail
set +x

repo='xxiamadelxx-blip/sending-couriers'
environment='android-production-release'
secret_name='STEADY_INCOME_SIGNING_ARCHIVE_B64'
source_archive="${1:?Usage: tools/configure_android_release_secret.sh /private/path/to/original-signing.zip}"

command -v gh >/dev/null || { echo 'GitHub CLI (gh) is required.' >&2; exit 2; }
command -v python3 >/dev/null || { echo 'Python 3 is required.' >&2; exit 2; }

private_dir="$(mktemp -d "${TMPDIR:-/tmp}/steady-income-secret.XXXXXX")"
chmod 700 "$private_dir"
trap 'rm -rf -- "$private_dir"' EXIT
private_archive="$private_dir/original-signing.zip"
install -m 600 -- "$source_archive" "$private_archive"

python3 tools/sign_transfer_apks.py --check-only --signing-archive "$private_archive" >/dev/null
python3 - "$private_archive" <<'PY'
import base64
from pathlib import Path
import sys

encoded_size = len(base64.b64encode(Path(sys.argv[1]).read_bytes()))
if encoded_size > 48000:
    raise SystemExit('Signing archive exceeds the GitHub Actions secret size limit.')
PY

if ! gh api "repos/${repo}/environments/${environment}" --jq \
  '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]?] | length' \
  | python3 -c 'import sys; raise SystemExit(0 if int(sys.stdin.read().strip() or "0") > 0 else 1)'; then
  echo 'The android-production-release environment must have at least one required reviewer before adding the signer secret.' >&2
  exit 3
fi

set -o pipefail
python3 - "$private_archive" <<'PY' | gh secret set "$secret_name" --env "$environment" --repo "$repo"
import base64
from pathlib import Path
import sys

sys.stdout.write(base64.b64encode(Path(sys.argv[1]).read_bytes()).decode('ascii'))
PY

echo "Configured ${secret_name} for protected environment ${environment}. The secret value was not displayed."
