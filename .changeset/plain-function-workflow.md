---
'@unikit-bridge/rustra': minor
---

Import commands from the generated entry point across Node, Bun, React Native and Tauri. `rustra add` previews integration into existing apps. New scaffolds register plain Rust functions annotated with `#[unikit::export]` and require `unikit-bridge` and `unikit-bridge-macros` 0.13.1 or later in the 0.13 line. Publish both crates before distributing these templates.

`rustra dev` rebuilds before publishing client changes, repairs missing generated files, and reconnects compatible Node and Bun debug runtimes without replaying calls. Restart after contract changes and rebuild native apps as before.

React's `useUnikit` shares and caches only explicitly marked `#[unikit::export(query)]` reads. Other commands run on `execute()`.
