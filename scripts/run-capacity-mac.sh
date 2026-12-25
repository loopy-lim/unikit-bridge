#!/usr/bin/env bash
set -euo pipefail
repo=loopy-lim/unikit-bridge
image=${1:?Pass a clean local Tart image with tart-guest-agent and an unconfigured Actions runner in /opt/actions-runner}
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || exit 2
script_dir=$(cd "$(dirname "$0")" && pwd)
[[ $(gh api "repos/$repo/actions/variables/RUSTRA_MAC_VM_ENABLED" --jq .value) == true ]] || exit 0
pending() { GITHUB_REPOSITORY=$repo MAC_VM_ENABLED=true node "$script_dir/macos-capacity.mjs" pending; }
request=$(pending)
[[ -n $request ]] || exit 0
read -r job label <<< "$request"
[[ $job =~ ^[0-9]+$ && $label =~ ^rustra-mac-([0-9]+)-2-[0-9a-f]{32}$ ]] || exit 1
run_id=${BASH_REMATCH[1]}
vm="rustra-ci-$job-$(uuidgen)"
TART_NO_AUTO_PRUNE=1 tart clone "$image" "$vm"
cleanup() { tart stop "$vm" >/dev/null 2>&1 || true; tart delete "$vm"; }
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
tart run --no-graphics --no-clipboard --no-audio --net-softnet "$vm" </dev/null &
for ((i=0;i<90;i++)); do
  if tart exec "$vm" /usr/bin/test -x /opt/actions-runner/run.sh 2>/dev/null; then break; fi
  sleep 2
done
tart exec "$vm" /usr/bin/test -x /opt/actions-runner/run.sh
tart exec --interactive "$vm" /bin/bash -c 'umask 077; cd /opt/actions-runner && cat > capacity-guard.sh && chmod 700 capacity-guard.sh' <<EOF
#!/bin/bash
set -eu
[[ \$GITHUB_REPOSITORY == '$repo' && \$GITHUB_RUN_ID == '$run_id' && \$GITHUB_RUN_ATTEMPT == 2 ]] || exit 1
case \$GITHUB_JOB in rust|rn-ios|uniffi-ios) ;; *) exit 1 ;; esac
EOF
[[ $(pending) == "$request" ]] || exit 0
[[ $(gh api "repos/$repo/actions/variables/RUSTRA_MAC_VM_ENABLED" --jq .value) == true ]] || exit 0
gh api --method POST "repos/$repo/actions/runners/generate-jitconfig" -f name="$vm" -F runner_group_id=1 -f "labels[]=$label" --jq '.encoded_jit_config' |
  /usr/bin/perl -e 'alarm 5400; exec @ARGV or die $!' tart exec --interactive "$vm" /bin/bash -c '
    set -eu
    read -r config
    cd /opt/actions-runner
    export ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/actions-runner/capacity-guard.sh
    exec ./run.sh --jitconfig "$config"'
