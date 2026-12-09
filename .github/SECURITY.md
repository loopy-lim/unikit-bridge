# Security Policy

## Supported Versions

unikit is pre-1.0 — security fixes land on `main` and ship in the next
minor release. The supported line covers the `@unikit-bridge/rustra` npm package
and the `unikit-bridge` Rust crate.

| Version | Supported |
| ------- | --------- |
| 0.13.x  | ✅        |
| < 0.13  | ❌        |

## Reporting a Vulnerability

**Do not open a public issue for security vulnerabilities.**

Use [GitHub private vulnerability reporting](https://github.com/loopy-lim/unikit-bridge/security/advisories/new)
(Repo → Security → Report a vulnerability). If private reporting is ever unavailable,
open a public issue that only asks for a private security contact — do not include
vulnerability details in it.

Include:

- Affected surface (Rust crate / npm package / FFI boundary / CI workflow)
- Minimal reproduction (wire bytes, payload, or repo steps)
- Impact assessment (RCE / memory safety / DoS / supply chain)

You will get an acknowledgment within 7 days. Valid reports are credited
in the advisory unless you prefer to stay anonymous.

## Scope

**In scope:**

- `crates/unikit-bridge` — the FFI boundary, panic guards, buffer
  allocation/free protocol, payload size gates
- `packages/*` — generated code injection (identifier whitelisting),
  transport framing
- Codegen output executed by consumers (`rustra codegen`, alias `rustra generate`)

**Out of scope:**

- Example apps (`examples/*`) misused as production code
- Vulnerabilities in dependencies — report those upstream; we track
  RUSTSEC advisories via CI (`cargo audit` + `cargo deny`)
- DoS via absurdly sized but contract-valid payloads (the 1 MiB gate is
  a sanity limit, not a security boundary)
