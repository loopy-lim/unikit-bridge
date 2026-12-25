#!/bin/bash -p
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
if [[ $# == 0 ]]; then
  [[ ${SUDO_USER:-} =~ ^[a-zA-Z0-9_-]+$ && $(id -un) == git-tester ]] || exit 2
  IFS=' ' read -r pr head base merge extra || exit 2
  [[ -z $extra ]] || exit 2
  exec /usr/bin/env -i HOME=/Users/git-tester USER=git-tester LOGNAME=git-tester PATH="$PATH" LANG=en_US.UTF-8 \
    /bin/bash --noprofile --norc /Library/GitTester/bin/git-tester-mac.sh "$pr" "$head" "$base" "$merge" "/Users/$SUDO_USER" </dev/null
fi
[[ $(uname -s) == Darwin && $(uname -m) == arm64 && $(id -un) == git-tester && $(id -u) == 502 ]] || exit 2
[[ $# == 5 && $1 =~ ^[1-9][0-9]*$ && $2 =~ ^[0-9a-f]{40}$ && $3 =~ ^[0-9a-f]{40}$ && $4 =~ ^[0-9a-f]{40}$ ]] || exit 2
[[ $HOME == /Users/git-tester && ! -L $HOME && $(stat -f '%Su:%Lp' "$HOME") == git-tester:700 ]] || exit 2
[[ $5 =~ ^/Users/[a-zA-Z0-9_-]+$ && $5 != "$HOME" && -d $5 && ! -L $5 && ! -x $5 && ! -r $5 ]] || exit 2
[[ $(dscl . -read "/Users/${5##*/}" NFSHomeDirectory) == "NFSHomeDirectory: $5" && $(stat -f '%Su' "$5") == "${5##*/}" ]] || exit 2
[[ $(id -Gn) != *admin* && -z ${GH_TOKEN-}${GITHUB_TOKEN-}${SSH_AUTH_SOCK-}${NPM_TOKEN-} ]] || exit 2
[[ $(df -Pk "$HOME" | awk 'END {print $4}') -ge 31457280 ]] || exit 2
pr=$1
head=$2
base=$3
merge=$4
tools=/Library/GitTester/tools
export PATH="$tools/bin:$tools/rust/bin:$PATH:/opt/homebrew/Cellar/cocoapods/1.17.0/bin"
for tool in node bun bunx npm cargo rustc pod; do
  path=$(command -v "$tool")
  [[ ! -w $path && ! -w ${path%/*} ]] || exit 2
done
lock="$HOME/.mac-ci-lock"
mkdir "$lock"
work=''
sim=''
cleanup() {
  cd /
  if [[ -n $sim ]]; then
    /usr/bin/xcrun simctl --set "$work/devices" shutdown "$sim" >/dev/null 2>&1 || true
    /usr/bin/xcrun simctl --set "$work/devices" delete "$sim"
  fi
  if [[ -n $work ]]; then rm -rf -- "$work"; fi
  rmdir "$lock"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
work=$(mktemp -d "$HOME/job.XXXXXXXX")
export HOME="$work/home" CFFIXED_USER_HOME="$work/home" RUNNER_TEMP="$work/temp" TMPDIR="$work/temp/" CARGO_HOME="$work/cargo"
export COCOAPODS_DISABLE_STATS=true UNIKIT_CI_SIM_SET="$work/devices"
export CI=true GIT_TERMINAL_PROMPT=0 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export CARGO_INCREMENTAL=0 BUN_INSTALL_CACHE_DIR="$work/bun" npm_config_cache="$work/npm"
mkdir "$HOME" "$RUNNER_TEMP" "$CARGO_HOME" "$UNIKIT_CI_SIM_SET"
cd "$work"
[[ $(rustc --version) == 'rustc 1.95.0 '* && $(node -v) == v22.* && $(bun --version) == 1.4.0 ]] || exit 2
git init --quiet src
cd src
git -c credential.helper= fetch --no-tags --depth=1 https://github.com/loopy-lim/unikit-bridge.git "refs/pull/$pr/merge"
[[ $(git rev-parse FETCH_HEAD) == "$merge" ]] || exit 1
[[ $(git cat-file -p FETCH_HEAD | awk '/^$/{exit} /^parent /{print $2}') == "$base"$'\n'"$head" ]] || exit 1
git checkout --quiet --detach "$merge"
[[ $(git rev-parse HEAD) == "$merge" ]]
grep -q UNIKIT_CI_SIM_UDID examples/uniffi-ios-smoke/build-and-run.sh
grep -q UNIKIT_CI_SIM_UDID scripts/ci-ios-runtime-smoke.sh
cargo test -p unikit-bridge -p unikit-calculator-example
cargo build -p unikit-calculator-example --release
sim=$(xcrun simctl --set "$UNIKIT_CI_SIM_SET" create "git-tester-$pr-$(uuidgen)" com.apple.CoreSimulator.SimDeviceType.iPhone-17 com.apple.CoreSimulator.SimRuntime.iOS-26-4)
export UNIKIT_CI_SIM_UDID="$sim"
bash examples/uniffi-ios-smoke/build-and-run.sh
export EXPO_PUBLIC_UNIKIT_CI_TRACE=1
bun install --frozen-lockfile
bun run build
bun install --cwd examples/react-native-calculator --frozen-lockfile
bun run --cwd examples/react-native-calculator codegen
bun run verify:consumer:react-native
(
  cd examples/react-native-calculator
  bunx expo prebuild --platform ios --no-install
  cd ios
  pod install --project-directory=.
  xcodebuild -workspace reactnativecalculator.xcworkspace -scheme reactnativecalculator -configuration Release -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO -derivedDataPath "$RUNNER_TEMP/unikit-ios-dd" build
)
bash scripts/ci-ios-runtime-smoke.sh
