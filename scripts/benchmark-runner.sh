#!/usr/bin/env bash
set -euo pipefail
cpu=$(python3 -c 'import os; print(max(os.sched_getaffinity(0)))')
taskset -c "$cpu" true
echo "CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_RUNNER=taskset -c $cpu" >> "$GITHUB_ENV"
if [[ "$BOOTSTRAP_BASELINE" == true ]]; then exit 0; fi
if [[ -z "$COMPARISON_REF" ]]; then
  COMPARISON_REF=$(jq -er '.workflow.GITHUB_SHA' target/criterion/runner-environment.json)
  [[ "$COMPARISON_REF" =~ ^[0-9a-f]{40}$ ]]
  if [[ "$COMPARISON_REF" == "${GITHUB_SHA:-}" ]]; then
    echo 'REUSE_ACCEPTED=true' >> "$GITHUB_ENV"
    exit 0
  fi
  mv target/criterion "$RUNNER_TEMP/accepted-criterion"
fi
[[ "$COMPARISON_REF" =~ ^[0-9a-fA-F]{40}$ ]]
echo "COMPARISON_REF=$COMPARISON_REF" >> "$GITHUB_ENV"
