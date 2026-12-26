# Node scaffold: warm Rust echo

Linux x86_64, Ryzen 9 9950X, Node v26.13.0, rustc 1.95.0, `cargo build --release`. Each cell measures **1,024** validated echoes in milliseconds, not one request. Seven interleaved rounds on a shared machine (elevated load average after compilation), 64 warm-up calls per case. No failed or incorrect responses. Each request carries a different short string within its run. Setup, process readiness and contract verification are outside the timed loop.

| Scaffold and transport                | Sequential median (range), ms | `invokeBatch`, 32 × 32, median (range), ms |
| ------------------------------------- | ----------------------------: | -----------------------------------------: |
| Previous default: `invoke` per entry  |     562.457 (516.832–612.951) |                  464.003 (434.765–599.797) |
| Previous `serve` opt-in, per entry    |           6.653 (6.028–7.861) |                        1.947 (1.898–2.787) |
| New default: `serve` with `invoke-v1` |           6.302 (5.989–8.719) |                        0.913 (0.869–1.091) |

The change in defaults accounts for most of the gain. In a separate CPU profile, the previous default spawned 512 children for 512 warm calls; `node:internal/child_process` `spawn` dominated active samples. The new default spawned none after readiness. With reuse already enabled, the batch now sends one request and one response instead of 32 of each (2.13× median throughput); sequential ranges overlap. This is not a cold-start, compute-heavy handler, or other-host result.

## Same process, same binary

A [separate run with the generated API](node-scaffold-batches.json) keeps the same `serve` process open across all four paths and rotates their order. Each sample times 32,768 checked echoes after 64 warm-ups. Seven samples per path, median (range) in milliseconds:

| API                                         | Requests per 32 echoes |                  Time, ms |
| ------------------------------------------- | ---------------------: | ------------------------: |
| Sequential `engine.invoke`                  |                     32 | 203.511 (187.971–218.464) |
| `Promise.all` over 32 `engine.invoke` calls |                     32 |    53.622 (49.543–63.902) |
| `engine.invokeBatch` with prebuilt entries  |                      1 |    27.366 (25.518–28.067) |
| Generated `echo.batch` with plain inputs    |                      1 |    28.572 (25.929–29.481) |

The wire batch delivered 1.96× the throughput of independently dispatched calls grouped with `Promise.all`, or 1.88× through the generated API. These ratios exclude process reuse. A separate stdin-write count for 1,024 echoes was 1,024 vs 32. The JSON also includes a repeat of the shorter scaffold comparison above, not the original run.

## Reproduce

Use `bun run try:node` at `af15614f` and with the new scaffold, retaining both printed app directories. Compile each app with `node_modules/.bin/tsc -p "$app" --outDir "$app/dist"` from the repository root. Build each Rust app from its own directory with `cargo build --release --bin unikit-app --target-dir target` so Cargo cannot reuse the other app's binary. Use the same built JS adapter for both projects. From the updated checkout:

```sh
node scripts/node-scaffold-bench.mjs \
  "$old/dist/generated/node.js" "$new/dist/generated/node.js" \
  "$old/target/release/unikit-app" "$new/target/release/unikit-app"
```

The harness also runs the persistent entry against the old Rust binary to isolate the cost of per-entry dispatch. It checks process creation outside the timed loop, negotiated batch support, response count, order and content.
