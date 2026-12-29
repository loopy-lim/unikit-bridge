English | [한국어](learn.ko.md)

# Call your first Rust command

Add two numbers in Rust and print the result in TypeScript. Install Rust 1.88+, a native linker, Bun 1.4+, and Node.js 18+. [Set up another host](README.md#choose-your-path)

## Create a project

To try the 0.18 template in this checkout, run `bun run try:node` at the repository root and enter the example directory it prints. For the registry version, run:

```bash
bunx --bun @unikit-bridge/rustra@0.18.0 init my-project --setup
cd my-project
```

The 0.17 template prints `hello from TypeScript`. To follow along on that version, append the Rust function below to `src/lib.rs` and replace `src/index.ts` with the TypeScript below. The new scaffold includes both snippets and prints `42` on the first call.

## Follow the call

`add` in `src/commands.rs` does the arithmetic:

```rust
#[unikit::export]
fn add(a: i32, b: i32) -> i32 {
    a.saturating_add(b)
}
```

`src/index.ts` calls the generated function:

```ts
import { add } from './generated/index.js';

console.log(await add(20, 22));
```

## Try a change

Replace `a.saturating_add(b)` with `a.saturating_mul(b)`, save, and run:

```bash
bun run start
```

The result is now `440`. The argument and return types stayed the same, so the TypeScript call still works. If you only edit `src/index.ts`, run `bun run demo`. For repeated Rust edits, keep `bun run dev` running in a second terminal.

**Exercise:** Keep the Rust multiplication code and call `add(21, 22)` in `src/index.ts`. What will `bun run demo` print?

> Answer: `462`. If you see `440`, check that you saved the TypeScript file. If you see `43`, the binary still adds the numbers. Run `bun run start` to rebuild it.

## Troubleshooting

- If installation fails, check [package availability and versions](registry-onboarding.md).
- If the project already exists, run `bun run doctor`, then `bun run setup`. You don't need `init --force`, which overwrites scaffold files.
- If you change types, run `bun run codegen` and update the caller. Edits inside `src/generated` disappear on regeneration.

## What to learn next

- [Commands that take structs](getting-started.md#2-minimal-example-calculator)
- [Register a plain function](function-registration.md)
- [Send events and use channels](events-and-channels.md)
