---
'@unikit-bridge/rustra': minor
---

New projects use `unikit-bridge` 0.14 and `schemars` 1.2.3 together. Keep `schemars` 0.8 with bridge 0.13. Migrate manual `JsonSchema` implementations to the 1.x API and give generic instantiations distinct names with `#[schemars(rename = "Wrapper_for_{T}")]`. The bridge continues to emit Draft-07. Regenerate your schema and run `rustra diff` before deploying.
