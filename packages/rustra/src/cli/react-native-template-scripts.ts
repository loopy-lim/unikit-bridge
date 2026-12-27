function shellSingleQuoted(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

const rustArchiveBuild = (optLevel: 's' | 'z') => `PROFILE=\${UNIKIT_PROFILE:-release}

build_archive() {
  if [ "$PROFILE" = release ]; then
    export CARGO_PROFILE_RELEASE_LTO=\${CARGO_PROFILE_RELEASE_LTO:-fat}
    export CARGO_PROFILE_RELEASE_OPT_LEVEL=\${CARGO_PROFILE_RELEASE_OPT_LEVEL:-${optLevel}}
    export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=\${CARGO_PROFILE_RELEASE_CODEGEN_UNITS:-1}
    set -- "$@" rustc --release --crate-type staticlib
  else
    set -- "$@" build
  fi
  "$@" --manifest-path "$MANIFEST_PATH" -p "$PACKAGE" --lib --target-dir "$TARGET_DIR"
}`;

const pruneBuiltins = `prune_builtins() (
  cd "$1"
  [ "$PROFILE" = release ] && [ "\${UNIKIT_KEEP_BUILTINS:-0}" != 1 ] || exit 0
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
)`;

export function renderIosBuild(options: {
  manifestFromModule: string;
  rustPackage: string;
  rustLibrary: string;
}): string {
  return `#!/bin/sh
set -eu

MODULE_DIR=$(cd "$(dirname "$0")/.." && pwd)
MANIFEST_PATH="$MODULE_DIR/${options.manifestFromModule}"
PACKAGE=${shellSingleQuoted(options.rustPackage)}
LIBRARY=${shellSingleQuoted(options.rustLibrary)}
TARGET_DIR="$MODULE_DIR/build/target"
CARGO_BIN=\${CARGO_BIN:-cargo}
${rustArchiveBuild('z')}
OUT="$MODULE_DIR/ios/rust/lib"
mkdir -p "$OUT"
WORK=$(mktemp -d "$OUT/.build.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
STAGED="$WORK/result.a"
${pruneBuiltins}

build_target() {
  CARGO_BUILD_TARGET="$1" build_archive "$CARGO_BIN"
  cp "$TARGET_DIR/$1/$PROFILE/lib$LIBRARY.a" "$WORK/archive.a"
  if [ "$PROFILE" = release ]; then
    xcrun strip -S -x "$WORK/archive.a"
    prune_builtins "$WORK" "$(xcrun --find llvm-nm)" "$(xcrun --find ar)"
  fi
  mv "$WORK/archive.a" "$2"
}

if [ -n "\${UNIKIT_IOS_TARGET:-}" ]; then
  build_target "$UNIKIT_IOS_TARGET" "$STAGED"
else
  build_target aarch64-apple-ios-sim "$WORK/arm64.a"
  build_target x86_64-apple-ios "$WORK/x86_64.a"
  lipo -create "$WORK/arm64.a" "$WORK/x86_64.a" -output "$STAGED"
fi
chmod 644 "$STAGED"
mv -f "$STAGED" "$OUT/lib$LIBRARY.a"
`;
}

export function renderAndroidBuild(options: {
  manifestFromModule: string;
  rustPackage: string;
  rustLibrary: string;
}): string {
  return `#!/bin/sh
set -eu

MODULE_DIR=$(cd "$(dirname "$0")/.." && pwd)
MANIFEST_PATH="$MODULE_DIR/${options.manifestFromModule}"
PACKAGE=${shellSingleQuoted(options.rustPackage)}
LIBRARY=${shellSingleQuoted(options.rustLibrary)}
TARGET_DIR="$MODULE_DIR/build/target"
CARGO_BIN=\${CARGO_BIN:-cargo}
${rustArchiveBuild('s')}
${pruneBuiltins}
ABIS=\${ANDROID_ABIS:-"x86_64-linux-android aarch64-linux-android"}

if [ ! -f "\${ANDROID_NDK_HOME:-}/source.properties" ]; then
  for SDK_ROOT in "\${ANDROID_HOME:-}" "\${ANDROID_SDK_ROOT:-}"; do
    [ -d "$SDK_ROOT/ndk" ] || continue
    for NDK_ROOT in "$SDK_ROOT"/ndk/*; do
      [ -f "$NDK_ROOT/source.properties" ] || continue
      ANDROID_NDK_HOME="$NDK_ROOT"
    done
  done
  export ANDROID_NDK_HOME
fi

cd "$(dirname "$MANIFEST_PATH")"
for TARGET in $ABIS; do
  build_archive "$CARGO_BIN" ndk -t "$TARGET"
  case "$TARGET" in
    x86_64-linux-android) ABI=x86_64 ;;
    aarch64-linux-android) ABI=arm64-v8a ;;
    armv7-linux-androideabi) ABI=armeabi-v7a ;;
    i686-linux-android) ABI=x86 ;;
    *) ABI="$TARGET" ;;
  esac
  OUT="$MODULE_DIR/android/src/main/cpp/libs/$ABI"
  mkdir -p "$OUT"
  ARCHIVE="$TARGET_DIR/$TARGET/$PROFILE/lib$LIBRARY.a"
  if [ "$PROFILE" = release ] && [ -n "\${ANDROID_NDK_HOME:-}" ]; then
    for STRIP in "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin/llvm-strip; do
      [ -x "$STRIP" ] || continue
      (
        WORK=$(mktemp -d "$OUT/.build.XXXXXX")
        trap 'rm -rf "$WORK"' EXIT
        "$STRIP" --strip-unneeded -o "$WORK/archive.a" "$ARCHIVE"
        BIN=$(cd "$(dirname "$STRIP")" && pwd)
        prune_builtins "$WORK" "$BIN/llvm-nm" "$BIN/llvm-ar"
        mv "$WORK/archive.a" "$OUT/lib$LIBRARY.a"
      )
      continue 2
    done
  fi
  cp "$ARCHIVE" "$OUT/lib$LIBRARY.a"
done
`;
}
