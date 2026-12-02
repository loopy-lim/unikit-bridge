---
'@unikit-bridge/rustra': minor
---

The bridge CLI is now `rustra`, without an `unikit` alias. After upgrading, replace `unikit` with `rustra` in shell commands and package scripts (including previously scaffolded projects). The package name, `unikit.json`, generated client API and `UNIKIT_*` environment variables are unchanged. The `unikit` command is reserved for UniKit Starter; the already-published 0.13.0 bridge still uses its original binary name.
