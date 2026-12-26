# @galerina/mutation-testing

Zero-trust automated mutation-testing module for Galerina core `.fungi` packages and user `.fungi` applications (`docs/TODO.md`, owner `t1352u`).

## Zero-Trust Properties

- **Isolated temp-dir recompilation:** Every baseline and mutant is copied to a fresh OS temp directory and compiled from `.fungi` to zero-import `.wasm` via `galerina.mjs build`; working trees are never modified.
- **Fail-closed classification (strictly tighter than Stryker):** Compile errors, timeouts, runtime traps, signature drift, and unexpected diffs classify as `UNRESOLVED` (`0`), **never** as `KILLED` (`+1`), and remain in the behavioral score denominator.
- **Behavioral kills only:** SHA-256 manifest or byte-identity pin-only failures without an observed behavioral difference are rejected (`SURVIVED_PIN_ONLY_REJECTED`, `-1`).
- **Separate behavioral vs equivalent reporting:** Declared equivalent mutants are verified and reported in their own bucket and never inflate behavioral kill counts; survival alone never establishes equivalence.
- **Six-class per-claim catalogue:** Covers `GUARD_DROP_OR_WIDEN`, `BOUNDARY_OFF_BY_ONE`, `DENY_OVER_UNKNOWN_DOMINANCE`, `OUT_OF_DOMAIN_AND_WIRE_MINUS_128`, `CANCEL_WORKER_WITHHOLDING`, and `AND_TO_OR_SWAP`.
- **Source restore & re-hash receipt:** Every run computes and verifies `preSha256 === postSha256` after temp-dir cleanup through `sourceRestoreIntegrityK3`.

## Scripts

- `npm run build:wasm` — compile `src/observations.fungi` and `src/mutation_policy.fungi` to zero-import WASM + manifest.
- `npm run verify:wasm` — byte-identical WASM + WAT + manifest verification.
- `npm test` — run policy, live `memory_envelope.fungi` 6-class catalogue, user `.fungi` app, and self-mutation (`M1`–`M6`) suites.

## RD-3981 Deterministic Property-Based Testing

- `src/property-testing.fungi` - pure zero-import K3 policy: run-budget/seed validation, deny-dominant per-case fold, property verdict, shrink-step acceptance, seed replay receipt, and the combined property + mutation quality gate.
- `wasm/property_testing.wasm` - zero-import WASM, built and verified by `wasm/build-property-testing.mjs` against `wasm/property-testing-manifest.json`; size and SHA-256 are pinned in the host runner.
- `host/property-testing.mjs` (export `./property-testing`) - deterministic SplitMix32/Mulberry32 generators (no `Math.random()`), deterministic shrinking gated by the WASM shrink-acceptance flow, reproducible seed replay receipts, and live cross-slice K3 properties over the pinned Slices 1-4 WASM artifacts, paired with mutation kills.
- `npm run build:property-wasm` / `npm run verify:property-wasm` - write / byte-identically verify `property_testing.wasm`.
- `npm test` - runs `tests/mutation-testing.test.mjs` and `tests/property-testing.test.mjs` sequentially.
