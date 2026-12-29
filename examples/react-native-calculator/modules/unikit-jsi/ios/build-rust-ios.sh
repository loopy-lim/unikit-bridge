#!/bin/sh
# ── unikit generated ────────────────────────────────────────
# File:   ios/build-rust-ios.sh
# Source: schema.json (single source of truth for this file)
# Regen:  rustra codegen --config unikit.json
# Stage:  rust-probe schema → ts renderer
# DO NOT EDIT — changes will be overwritten and fail codegen --check.
# ────────────────────────────────────────────────────────────

set -eu

MODULE_DIR=$(cd "$(dirname "$0")/.." && pwd)
MANIFEST_PATH="$MODULE_DIR/../../../calculator/Cargo.toml"
PACKAGE='unikit-calculator-example'
LIBRARY='unikit_calculator_example'
TARGET_DIR="$MODULE_DIR/build/target"
CARGO_BIN=${CARGO_BIN:-cargo}
PROFILE=${UNIKIT_PROFILE:-release}

build_archive() {
  if [ "$PROFILE" = release ]; then
    export CARGO_PROFILE_RELEASE_LTO=${CARGO_PROFILE_RELEASE_LTO:-fat}
    export CARGO_PROFILE_RELEASE_OPT_LEVEL=${CARGO_PROFILE_RELEASE_OPT_LEVEL:-z}
    export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=${CARGO_PROFILE_RELEASE_CODEGEN_UNITS:-1}
    set -- "$@" rustc --release --crate-type staticlib
  else
    set -- "$@" build
  fi
  "$@" --manifest-path "$MANIFEST_PATH" -p "$PACKAGE" --lib --target-dir "$TARGET_DIR"
}
OUT="$MODULE_DIR/ios/rust/lib"
mkdir -p "$OUT"
WORK=$(mktemp -d "$OUT/.build.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
STAGED="$WORK/result.a"
prune_builtins() (
  cd "$1"
  [ "$PROFILE" = release ] && [ "${UNIKIT_KEEP_BUILTINS:-0}" != 1 ] || exit 0
  [ -x "$2" ] && [ -x "$3" ] || exit 0
  "$2" --no-llvm-bc -g -A archive.a >symbols || exit 0
  unused=$(awk '
    NF == 0 { next }
    $1 !~ /^archive[.]a:[^:]+:$/ || (NF != 3 && NF != 4) { invalid=1; exit }
    {
      split($1, fields, ":")
      member = fields[2]
      if (member ~ /^compiler_builtins-[a-z0-9]+[.]compiler_builtins[.][a-z0-9]+-cgu[.][0-9]+[.]rcgu[.]o$/)
        builtin[member] = 1
      else
        live[member] = 1
      object[NR] = member
      symbol[NR] = $NF
      reference[NR] = (NF == 3)
    }
    END {
      if (invalid) exit
      do {
        changed = 0
        for (i in object)
          if (reference[i] && live[object[i]]) needed[symbol[i]] = 1
        for (i in object)
          if (!reference[i] && needed[symbol[i]] && !live[object[i]]) {
            live[object[i]] = 1
            changed = 1
          }
      } while (changed)
      for (member in builtin) if (!live[member]) print member
    }
  ' symbols)
  if [ -n "$unused" ]; then "$3" -d archive.a $unused; fi
)

build_target() {
  CARGO_BUILD_TARGET="$1" build_archive "$CARGO_BIN"
  cp "$TARGET_DIR/$1/$PROFILE/lib$LIBRARY.a" "$WORK/archive.a"
  if [ "$PROFILE" = release ]; then
    xcrun strip -S -x "$WORK/archive.a"
    prune_builtins "$WORK" "$(xcrun --find llvm-nm)" "$(xcrun --find ar)"
  fi
  mv "$WORK/archive.a" "$2"
}

if [ -n "${UNIKIT_IOS_TARGET:-}" ]; then
  build_target "$UNIKIT_IOS_TARGET" "$STAGED"
else
  build_target aarch64-apple-ios-sim "$WORK/arm64.a"
  build_target x86_64-apple-ios "$WORK/x86_64.a"
  lipo -create "$WORK/arm64.a" "$WORK/x86_64.a" -output "$STAGED"
fi
chmod 644 "$STAGED"
mv -f "$STAGED" "$OUT/lib$LIBRARY.a"
