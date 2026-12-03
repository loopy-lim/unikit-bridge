English | [한국어](./README.ko.md)

# Auth Example — Sessions/Tokens + Capability Gate

An example showing session token issuance and revocation plus access control based on
the Runtime Authority (capability). Deny-by-default — until a capability is explicitly
granted, a protected command does not even execute its handler.

## Structure

```
auth/
├── src/lib.rs            signIn/signOut/grant/adminStats (+ capability gate)
├── src/bin/invoke.rs     stdio line daemon(--serve) — structured error JSON responses
├── apps/node-app.ts      Node end-to-end demo (3-stage scenario)
├── tests/auth_flow.rs    Integration test (full capability flow)
└── ts/auth.test.ts       Unit test (mock engine + error code preservation)
```

## Run (end-to-end)

```bash
cargo build -p unikit-auth-example
bunx tsc -p examples/auth/tsconfig.json
node dist-ts/examples/auth/apps/node-app.js
```

Output:

```
[auth] user grant admin.stats → denied (role=user)
[auth] adminStats: sessions=2 uptime=0ms
[auth] after signOut: capability.denied (as expected)
[auth] PASS — capability gate verified (user denied / admin allowed / revoked)
```

## Scenario

1. A regular user (`password123`) is denied `grant` — role policy
2. The admin (`hunter2`) is granted the `admin.stats` capability and `adminStats` succeeds
3. After `signOut`, a re-invocation → `capability.denied` (the error code is preserved over the wire)

## Demo Policy (Production Replacement Points)

- Password verification: `"hunter2"` → admin (in reality, backend lookup/federation)
- Token: each sign-in draws 32 fresh random bytes. The role prefix is informational; the server looks up grants by session. Sessions for the same account have independent grants and revocation. At 1,024 active sessions a new login is refused without evicting existing sessions. This local demo has no automatic expiry and uses a public admin password. Do not deploy it as an authentication service.
- Session storage: in-process `BTreeMap` (in reality, Redis/DB)

The capability gate pattern itself (`UnikitError::capability_denied`) can be applied to
production as-is — see the Runtime Authority in `crates/unikit-bridge`.
