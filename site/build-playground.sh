#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
for operator in add multiply; do
  offset=0
  if [ "$operator" = multiply ]; then offset=5; fi
  RUSTRA_PLAYGROUND_OPERATOR="$operator" RUSTRA_PLAYGROUND_OFFSET="$offset" \
    cargo build --locked --manifest-path playground-core/Cargo.toml --target-dir ../target/site-playground --target wasm32-unknown-unknown --release
  bun playground-core/verify.mjs "$operator"
done
