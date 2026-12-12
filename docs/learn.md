English | [한국어](learn.ko.md)

# Call your first Rust command

Run `echo` to send a message from TypeScript to Rust and get it back. Then change just the Rust code to see where the result comes from.

## Create a project

You need Rust 1.88 or later, a native linker, Bun 1.4 or later, and Node.js 18 or later. Bun scaffolds this project; the **Node adapter** connects it to Rust. [Using another host? Start with its setup guide.](README.md#choose-your-path)

```bash
bunx --bun @unikit-bridge/rustra@0.15.0 init my-project --setup
cd my-project
```

The first command installs dependencies, generates a client, builds Rust, and runs a demo. Look for this line in the log:

```text
hello from TypeScript
```

## Follow the call

Find these lines in `src/index.ts`. You didn't have to implement `echo` in TypeScript. The generator used the Rust input and output types to create it.

```ts
const result = await echo({ message: 'hello from TypeScript' });
console.log(result.message);
```

In `src/lib.rs`, `echo` takes `input.message` and returns it inside `EchoOutput`. The generated client turns the result back into a TypeScript object. **Rust computes the result; TypeScript decides how to display it.**

## Try a change

Replace the body of `echo` in `src/lib.rs`. Keep the `#[unikit_bridge::command]` attribute above it.

```rust
fn echo(input: EchoInput) -> Result<EchoOutput> {
    Ok(EchoOutput { message: format!("Rust: {}", input.message) })
}
```

```bash
bun run start
```

You should see `Rust: hello from TypeScript`. The input and output still have the same shape, so the TypeScript code doesn't need to change.

**Challenge:** Leave Rust alone and change the message in `src/index.ts` to `hi`. What will you see when you run it again?

> Answer: `Rust: hi`. Rust adds the prefix. If you still see the old message, save both files and check that you're running `bun run start` inside `my-project`.

## Troubleshooting

- If installation fails, check [package availability and versions](registry-onboarding.md). From a repository checkout, you can also [run a local demo](getting-started.md#1-installation).
- If the project exists, run `bun run doctor` inside it to find missing tools, then retry `bun run start`. You don't need `init --force`, which overwrites scaffold files.
- If you changed a field name or type, run `bun run codegen` and update your call site. Edits to `src/generated` disappear the next time you generate the client.

## What to learn next

- [Add two numbers](getting-started.md#2-minimal-example-calculator) when your input and output have different shapes.
- [Register a plain function](function-registration.md) to reuse existing Rust code.
- [Send events and use channels](events-and-channels.md) to report progress more than once.
