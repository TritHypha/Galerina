# @galerina/fungi-schemas

Zero-trust Fungi-derived schema plugin replacing tracked TypeScript `.d.ts` declarations (**Stage 0 Decision 3**).

## Overview

- **Zero-import WASM policy (`src/schema_policy.fungi` -> `wasm/schema_policy.wasm`)**: 11 pure flows enforcing strong Kleene K3 (`+1` ALLOW, `0` UNKNOWN, `-1` DENY; `DENY > UNKNOWN > ALLOW`) across:
  - Type-surface zero-trust admission (rejects `any`, unmapped `null`/`undefined`, `NaN`, and ambient `declare global` / side-effect imports as `-1`; preserves `0` `UNKNOWN` for unmapped external types).
  - Canonical schema integrity & determinism (version `1`, canonically sorted declarations, non-empty export counts, valid SHA-256 pins for source, schema, and WASM).
  - Exact 1-to-1 tracked `.d.ts` inventory coverage (`coveredCount === trackedCount`, `uncoveredCount === 0`, `driftedCount === 0`, `extraCount === 0`).
  - Retirement readiness gate (`retirementReadinessK3`) and explicit owner-approval deletion gate (`deletionAuthorizationK3`, which remains `0` `UNKNOWN` until explicit owner approval — `.d.ts` files are never deleted automatically).
- **Zero-trust host generator & validator (`host/fungi-schemas.mjs`, `host/_k3.mjs`)**:
  - Zero `packages-ts` imports, zero JavaScript regular expressions, zero `Set`/`Map`.
  - SHA-256 WASM manifest pinning and `try/finally` linear-memory zero-scrubbing on every policy call.
  - Deterministically derives canonical JSON schemas under `schemas/` + `schemas/schema-manifest.json` for 100% of tracked `.d.ts` files in `Galerina`.

## Commands

```bash
# Check .fungi policy strictly (0 errors, 0 governance warnings)
node galerina.mjs check packages/fungi/core/fungi-schemas/src/schema_policy.fungi --strict-types --strict-governance

# Rebuild and verify zero-import WASM byte-identically
node packages/fungi/core/fungi-schemas/wasm/build-wasm.mjs --write
node packages/fungi/core/fungi-schemas/wasm/build-wasm.mjs

# Generate and verify canonical Fungi-derived schemas
node packages/fungi/core/fungi-schemas/host/fungi-schemas.mjs --write
node packages/fungi/core/fungi-schemas/host/fungi-schemas.mjs --verify

# Run sequential test + negative-control + live WASM mutation suite
node --test --test-concurrency=1 packages/fungi/core/fungi-schemas/tests/fungi-schemas.test.mjs
```
