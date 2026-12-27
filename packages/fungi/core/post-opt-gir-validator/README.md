# @galerina/post-opt-gir-validator

Zero-import `.fungi` WASM always-on post-optimization GIR v2 rewrite validator and `VerifiedUnit` backend admission gate (Slice 85, Blood Recommendation #3).

## Invariants

- **Always-on rewrite validation:** Validates `(before, after)` GIR v2 pairs against explicit closed-set witnesses (`sroa`, `jump_to_match`, `byte_load_merge`, `inline`, `branch_narrowing`, `identity`), enforcing single-pass homogeneity, disjoint targets, monotonic ownership narrowing, and zero unwitnessed IR mutations (`FUNGI-OPT-003`).
- **Structural & contract preservation:** Requires valid GIR v2 on both sides and exact preservation of flow signatures, contracts, effect envelopes, capabilities, and governance posture (`FUNGI-OPT-001`).
- **Security-invariant preservation:** Refuses any optimization rewrite that removes or weakens `scrub`, `fuel`, `thermal`, or `ct_pq` constant-time guards, or loosens any `budgetEnvelope` bound (`FUNGI-OPT-002`).
- **Unforgeable `VerifiedUnit` backend gate:** Mints a process-HMAC-bound, frozen `VerifiedUnit` token only on `+1` K3 verification and requires authentic, digest- and target-matched `VerifiedUnit` admission at every backend (`wasm-standalone`, `cranelift-aot`, `gir`, `slide`, `lyth-weaver`, `interpreter`, `check-only`) (`FUNGI-OPT-004`).
- **CFG-level guard placement (Slice 91):** Verifies per-flow and CFG-level placement rather than aggregate counts: all-exit secret scrub post-dominance (including `+1`, `0`, `-1`, and budget/thermal exits, plus per-slot liveness), fuel and thermal guard dominance across reachable exits and loop cycles, constant-time refusal of secret-dependent branches, and refusal of dead-block relocation or cross-flow guard smuggling (`FUNGI-OPT-005`). Independent of WASM so GIR v2 verification transfers directly to SLIDE/VOK and Cranelift native backends.
- **Program- & operation-bound Interval Certificates v2 (Slice 91):** Domain-separated length-framed SHA-256 certificates (`galerina.k3.interval-certificate.v2.bound`) bound to canonical `programDigest`, `flowName`, `opId`, `bitWidth` (32/64), and signedness, locally re-checked in BigInt arithmetic and gated by `pogvIntervalCertBindingK3`; missing, stale, unproved, or mismatched certificates never elide runtime checks (`FUNGI-OPT-006`).

## Commands

```bash
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/post-opt-gir-validator.test.mjs
```
