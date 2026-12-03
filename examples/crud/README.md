English | [한국어](./README.ko.md)

# CRUD Example

A full CRUD (Create, Read, Update, Delete) pattern example using unikit-bridge.

## Commands

| Command      | Input                   | Output        |
| ------------ | ----------------------- | ------------- |
| `createItem` | `{ name, value }`       | `{ item }`    |
| `getItem`    | `{ id }`                | `{ item }`    |
| `listItems`  | `{ minValue? }`         | `{ items }`   |
| `updateItem` | `{ id, name?, value? }` | `{ item }`    |
| `deleteItem` | `{ id }`                | `{ deleted }` |

## Reading several items

`getItems({ ids })` reads up to 128 IDs in one bridge call. Results preserve request order; missing IDs return `null`. A batch can copy up to 1 MiB of name and ID strings. Filtered `listItems` uses an ordered value index. When rows are not needed, `itemSummary({})` returns only the count and the write-maintained sum (`totalValue`, a decimal string).

`apps/node-app.ts` uses `createItemReader` to batch same-turn reads and share overlapping requests. It caches up to 256 entries and does not cache failures. `itemChanges({ since })` returns IDs created, updated or deleted in the last 128 mutations. At a freshness boundary, invalidate changed IDs or clear the cache on `reset`. This is not a transactional snapshot of writes concurrent with refresh. Scope the reader and cursor to **one authorization context and one Rust process lifetime**; discard both on restart, logout or permission changes. This example is a local single-user process, not an authenticated HTTP service.

## Build

```sh
cargo build -p unikit-crud-example
```

## TypeScript Code Generation

```sh
bun run --cwd examples/crud codegen   # Rust schema probe + TS render + host entry in one shot
# or from this directory: bun run codegen
```

Generated into `examples/crud/generated/`:

- `schema.json` — JSON Schema for all commands (published by the Rust probe)
- `types.ts` — TypeScript type definitions (rendered by `rustra codegen`)
- `commands.ts` — type-safe command helper functions
- `contract.ts` — contract hash for compatibility checks
- `node.ts` — generated Node host entry (bootstrap + engine setup), enabled by the `node` key in `unikit.json`

## Tests

```sh
bunx tsc -p examples/crud/tsconfig.json
node --test dist-ts/examples/crud/ts/*.test.js
cargo test -p unikit-crud-example
bun run test:runtime:crud
node dist-ts/examples/crud/apps/read-bench.js   # same 128 rows, serial vs cold batch
```

## Usage from TypeScript

The `node` host in `unikit.json` generates `node.ts`, which bootstraps the
engine (strict contract verification, release/debug binary candidate
resolution) and installs it lazily — generated commands take a single input
object and no engine parameter, exactly like the calculator example:

```ts
import { createItem, getItem, unikit } from './generated/node.js';

const { item } = await createItem({ name: 'Widget', value: 42 });
console.log(item.id, item.name, item.value);
console.log((await getItem({ id: item.id })).item);

unikit.dispose(); // engine subprocess teardown
```

Prerequisite: `cargo build -p unikit-crud-example` — the entry resolves
`target/release/` first, then `target/debug/`.

`node.persistent: true` in this example's config keeps one Rust process alive
across commands, so the in-memory store survives `create → get → update → delete`.
The binary implements the NDJSON `serve` protocol. For a custom server flag,
set `node.args` explicitly. Call `unikit.dispose()` when the application closes.
Without this option, schemas without events retain the one-shot `invoke` protocol.

Run the actual generated Node consumer with `bun run test:runtime:crud` from
the repository root.
