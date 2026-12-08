#!/usr/bin/env bash
# One-time owner setup for the protected production signing environment.
set -euo pipefail
set +x

repo='xxiamadelxx-blip/sending-couriers'
environment='android-production-release'
owner='xxiamadelxx-blip'

command -v gh >/dev/null || { echo 'GitHub CLI (gh) is required.' >&2; exit 2; }
login="$(gh api user --jq .login)"
if [[ "$login" != "$owner" ]]; then
  echo "Authenticate gh as ${owner}; current account is not permitted to configure this production environment." >&2
  exit 3
fi
owner_id="$(gh api "users/${owner}" --jq .id)"

OWNER_ID="$owner_id" python3 - <<'PY' | gh api --method PUT "repos/${repo}/environments/${environment}" --input - >/dev/null
import json
import os

print(json.dumps({
    "wait_timer": 0,
    "prevent_self_review": False,
    "reviewers": [{"type": "User", "id": int(os.environ["OWNER_ID"])}],
    "deployment_branch_policy": {
        "protected_branches": False,
        "custom_branch_policies": True,
    },
}))
PY

branch_policy="repos/${repo}/environments/${environment}/deployment-branch-policies"
if ! gh api "$branch_policy" --jq '.branch_policies[]?.name' | grep -Fxq main; then
  gh api --method POST "$branch_policy" -f name=main -f type=branch >/dev/null
fi

gh api "repos/${repo}/environments/${environment}" --jq \
  '{name,reviewers:[.protection_rules[]? | select(.type=="required_reviewers") | .reviewers[]?],deployment_branch_policy}'
echo 'Environment configured. Add the original signer only with tools/configure_android_release_secret.sh.'
