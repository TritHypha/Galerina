# @galerina/post-opt-gir-validator

Zero-import `.fungi` WASM always-on post-optimization GIR v2 rewrite validator and `VerifiedUnit` backend admission gate (Slice 85, Blood Recommendation #3).

## Invariants

- **Always-on rewrite validation:** Validates `(before, after)` GIR v2 pairs against explicit closed-set witnesses (`sroa`, `jump_to_match`, `byte_load_merge`, `inline`, `branch_narrowing`, `identity`), enforcing single-pass homogeneity, disjoint targets, monotonic ownership narrowing, and zero unwitnessed IR mutations (`FUNGI-OPT-003`).
- **Structural & contract preservation:** Requires valid GIR v2 on both sides and exact preservation of flow signatures, contracts, effect envelopes, capabilities, and governance posture (`FUNGI-OPT-001`).
- **Security-invariant preservation:** Refuses any optimization rewrite that removes or weakens `scrub`, `fuel`, `thermal`, or `ct_pq` constant-time guards, or loosens any `budgetEnvelope` bound (`FUNGI-OPT-002`).
- **Unforgeable `VerifiedUnit` backend gate:** Mints a process-HMAC-bound, frozen `VerifiedUnit` token only on `+1` K3 verification and requires authentic, digest- and target-matched `VerifiedUnit` admission at every backend (`wasm-standalone`, `cranelift-aot`, `gir`, `slide`, `lyth-weaver`, `interpreter`, `check-only`) (`FUNGI-OPT-004`).
- **CFG-level guard placement (Slice 91):** Verifies per-flow and CFG-level placement rather than aggregate counts: all-exit secret scrub post-dominance (including `+1`, `0`, `-1`, and budget/thermal exits, plus per-slot liveness), fuel and thermal guard dominance across reachable exits and loop cycles, constant-time refusal of secret-dependent branches, and refusal of dead-block relocation or cross-flow guard smuggling (`FUNGI-OPT-005`). Independent of WASM so GIR v2 verification transfers directly to SLIDE/VOK and Cranelift native backends.
- **Program- & operation-bound Interval Certificates v2 (Slice 91):** Domain-separated length-framed SHA-256 certificates (`galerina.k3.interval-certificate.v2.bound`) bound to canonical `programDigest`, `flowName`, `opId`, `bitWidth` (32/64), and signedness, locally re-checked in BigInt arithmetic and gated by `pogvIntervalCertBindingK3`; missing, stale, unproved, or mismatched certificates never elide runtime checks (`FUNGI-OPT-006`).

- **Full block-level CFG lowering & legacy summary-only refusal (Slice 92):** Extended `post_opt_gir_validator.fungi` to 14 pure K3 flows (`post_opt_gir_validator.wasm`, 1,333 B, 0 imports, SHA-256 `97bdfac63d58c806f014bb2fea8d789e690e2bfb561c8556a1397e1527bad866`) adding `pogvFullBlockLoweringGateK3`. Compiler GIR v2 lowering (`core-compiler/host/gir-cfg-lowering.mjs`) emits complete basic-block CFGs with entry and loop-header `gir.fuel_check` / `gir.thermal_check`, named secret loads/allocs/copies (including loop-carried taint and postfix secret types), taint-tracked branch/conditional-trap terminators, and all-exit `gir.scrub`. The validator refuses legacy summary-only flows without blocks, incomplete `cfgLowering`, missing or under-materialized reachable block-level guards relative to `securityGuards`, and unguarded entry blocks (`FUNGI-OPT-007`, `FUNGI-OPT-005`). Kept backend-agnostic and independent of WASM so the WASM + SLIDE/VOK hybrid can later replace WASM entirely.

- **Zero-`FUNGI-EXIT-CHAIN` strict governance & SLIDE/VOK GIR v2 guard-verified admission (Slice 93):** Refactored `pogvAndK3`, `pogvWitnessSoundnessK3`, and `pogvIntervalCertBindingK3` in `post_opt_gir_validator.fungi` to flat `match`/helper form with zero nested `else { if }` chains (eliminating all 12 pre-existing `FUNGI-EXIT-CHAIN` diagnostics; `galerina.mjs check --strict-types --strict-governance` now exits `0` with `0` errors and `0` governance warnings across 20 flows) and added `pogvSlideVokAdmissionGateK3` (`post_opt_gir_validator.wasm`, 1,562 B, 0 imports, SHA-256 `285537beff8f4b04036b21188f3479d7b322b58cc8ba85a6728eadfa9ab47552`). Added `evaluateSlideVokGirV2Admission` (`FUNGI-OPT-008`, `galerina.slide-vok.gir-v2-handoff.v1`) re-exported from `@galerina/core-compiler` to connect bound `"slide"` `VerifiedUnit` verification, full block-level CFG lowering, all-exit secret scrub and fuel/thermal dominance checks, and fresh `@galerina/tri-pipe` SLIDE/VOK request binding without releasing authority or mutating SLIDE.

## Commands

```bash
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/post-opt-gir-validator.test.mjs
```
