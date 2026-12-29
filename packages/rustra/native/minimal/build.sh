#!/bin/sh
set -eu
module=$(cd "$(dirname "$0")" && pwd)
cd "$(dirname "$module/@MANIFEST@")"
work=$(mktemp -d "$module/.archive.XXXXXX")
trap 'rm -rf "$work"' EXIT

build() {
  target=$1
  out=$2
  mkdir -p "$out"
  cargo rustc --locked --release --lib --crate-type staticlib --target "$target" -- --emit="obj=$work/bridge.o"
  if [ -n "$lld" ]; then
    "$strip" -S --strip-unneeded "$work/bridge.o"
    printf '%s\n' 'SECTIONS { .text : { *(.text .text.*) } .data.rel.ro : { *(.data.rel.ro .data.rel.ro.*) } }' > "$work/merge.ld"
    "$lld" -r -T "$work/merge.ld" "$work/bridge.o" -o "$work/merged.o"
    mv "$work/merged.o" "$work/bridge.o"
  else
    "$strip" -S -x "$work/bridge.o"
  fi
  "$ar" rcs "$work/bridge.a" "$work/bridge.o"
  size=$(wc -c < "$work/bridge.a")
  mv "$work/bridge.a" "$out/lib@LIBRARY@.a"
  echo "$target: $size bytes"
}

case "$1" in
  ios)
    ar=$(xcrun --find ar)
    lld=
    strip=$(xcrun --find strip)
    case $(uname -m) in
      arm64) simulator=aarch64-apple-ios-sim ;;
      *) simulator=x86_64-apple-ios ;;
    esac
    build "${UNIKIT_IOS_TARGET:-$simulator}" "$module/ios/lib"
    ;;
  android)
    ndk=${ANDROID_NDK_HOME:-${ANDROID_HOME:?Set ANDROID_HOME or ANDROID_NDK_HOME}/ndk/27.1.12297006}
    for bin in "$ndk"/toolchains/llvm/prebuilt/*/bin; do
      [ -x "$bin/llvm-ar" ] && break
    done
    ar=$bin/llvm-ar
    lld=$bin/ld.lld
    strip=$bin/llvm-strip
    for target in ${ANDROID_ABIS:-aarch64-linux-android x86_64-linux-android}; do
      case "$target" in
        aarch64-linux-android) abi=arm64-v8a ;;
        x86_64-linux-android) abi=x86_64 ;;
        *) echo "Unsupported target: $target" >&2; exit 1 ;;
      esac
      build "$target" "$module/android/src/main/cpp/libs/$abi"
    done
    ;;
  *) exit 2 ;;
esac
