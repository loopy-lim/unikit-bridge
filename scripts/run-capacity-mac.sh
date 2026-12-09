#!/usr/bin/env bash
set -euo pipefail
repo=loopy-lim/unikit-bridge
image=${1:?Pass a clean local Tart image with tart-guest-agent and an unconfigured Actions runner in /opt/actions-runner}
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || exit 2
script_dir=$(cd "$(dirname "$0")" && pwd)
sha=$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)
id=$(gh api "repos/$repo/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=$sha&per_page=10" --jq '[.workflow_runs[]|select(.run_attempt==2 and (.status=="queued" or .status=="in_progress"))][0].id // empty')
[[ -n $id ]] || exit 0
label=$(GITHUB_REPOSITORY=$repo RUN_ID=$id HEAD_SHA=$sha ATTEMPT=1 MAC_VM_ENABLED=true node "$script_dir/macos-capacity.mjs" route)
[[ $label == "rustra-mac-$id-2" ]] || exit 0
job=$(gh api "repos/$repo/actions/runs/$id/attempts/2/jobs?per_page=100" | jq -r --arg label "$label" '[.jobs[]|select(.status=="queued" and (.labels|index($label)) and (.name=="rust (macos-latest)" or .name=="rn-ios" or .name=="uniffi-ios"))][0].id // empty')
[[ -n $job ]] || exit 0
vm="rustra-ci-$job-$(uuidgen)"
tart clone "$image" "$vm"
cleanup() { tart stop "$vm" >/dev/null 2>&1 || true; tart delete "$vm"; }
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
tart run --no-graphics --no-clipboard --no-audio --net-softnet "$vm" </dev/null &
for ((i=0;i<90;i++)); do
  if tart exec "$vm" /usr/bin/test -x /opt/actions-runner/run.sh 2>/dev/null; then break; fi
  sleep 2
done
tart exec "$vm" /usr/bin/test -x /opt/actions-runner/run.sh
gh api --method POST "repos/$repo/actions/runners/generate-jitconfig" -f name="$vm" -F runner_group_id=1 -f "labels[]=$label" --jq '.encoded_jit_config' |
  tart exec --interactive "$vm" /bin/bash -c 'read -r config && cd /opt/actions-runner && exec ./run.sh --jitconfig "$config"'
