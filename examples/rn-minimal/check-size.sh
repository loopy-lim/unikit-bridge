#!/bin/sh
set -eu
limit=500000
case "$1" in
  *.apk)
    unzip -l "$1" | awk -v limit="$limit" '
      $4 ~ /^lib\/[^/]+\/libunikit_bridge[.]so$/ {
        print $4, $1, "bytes"
        found++
        if ($1 <= 0 || $1 > limit) failed=1
      }
      END { exit (!found || failed) }
    '
    ;;
  *.a)
    rust=modules/bridge/ios/lib/libunikit_rn_minimal.a
    test -s "$rust" && test -s "$1" || exit 1
    total=$(( $(wc -c < "$rust") + $(wc -c < "$1") ))
    echo "iOS Rust + JSI: $total bytes"
    test "$total" -le "$limit"
    ;;
  *) echo "Expected a Release APK or iOS libUnikitBridge.a" >&2; exit 2 ;;
esac
