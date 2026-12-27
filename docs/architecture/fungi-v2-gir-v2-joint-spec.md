# Joint `.fungi` v2 + GIR v2 Architecture Specification

> **Status:** Active architecture specification — Slices V2-1 through V2-4 zero-import WASM policy and host contracts implemented on `main` in `packages/fungi/core/core-compiler` (27 zero-import WASM modules, 1,172 exported flows, 186,585 WASM bytes); Slice V2-5 native AOT backend pending; DEPLOYMENT HOLD, Step Y, and Step Z unchanged.
> **Original Stage 2 Baseline:** `3c02f72be` (`main`, Stage 2 `core-compiler` Slice 8 complete; 21 modules / 996 flows / 165,655 bytes).
> **Primary Inputs:** `docs/architecture/fungi-v2-ideas-and-examples.md`, `docs/TODO.md`, `packages/fungi/core/core-compiler/wasm/build-manifest.json`, `packages/fungi/core/core-compiler/host/gir.mjs`, `docs/architecture/k3-interval-certificate-b6-2026-12-21.md`, `docs/architecture/memory-lifecycle-m01-m20-2026-12-21.md`, `docs/architecture/m03-w06-w08-memory-envelope-2026-12-21.md`, `docs/architecture/core-passive-hardware-management-2026-12-23.md`.

---

## 1. Executive Summary & Sequencing Rationale

### 1.1 Stage 2 Verified Baseline

Stage 2 established a deterministic, zero-import self-hosted `.fungi` v1 compiler baseline in `packages/fungi/core/core-compiler` (manifest schema `galerina.core-compiler.wasm-manifest.v1`) alongside the TCB helper split (`@galerina/core-helpers` in `packages/fungi/core/core-helpers` at `e4cd1bc2e` for Galerina core packages, and `@galerina/fungi-helpers` at `0d42e0c89` for user `.fungi` apps):

- **Core compiler WASM suite (`3c02f72be`):** 21 zero-import WASM modules, **996** exported flows, **165,655** total WASM bytes, **0** WASM imports across all 21 artifacts, byte-identical under deterministic rebuild and 7-stage self-hosted fixpoint checks.
- **Compiler slice lineage on `main`:**
  - Slice 1 (`eb89b35a6`): `compiler_lexer_vocab` (144 flows, 20,009 B), `compiler_lexer_scan` (60 flows, 7,394 B)
  - Slice 2 (`0c450f5a1`): `compiler_k3_verdict` (27 flows, 2,140 B), `compiler_effect_policy` (70 flows, 14,236 B), `compiler_governance_policy` (32 flows, 4,087 B)
  - Slice 3 (`96d60f4d0`): `compiler_parser_policy` (90 flows, 17,806 B), `compiler_syntax_safety` (55 flows, 8,876 B)
  - Slice 4 (`17e0a4c83`): `compiler_i32_range` (29 flows, 2,650 B), `compiler_type_policy` (122 flows, 27,616 B), `compiler_value_state` (81 flows, 17,668 B)
  - Slice 5 (`adca4b244`): `compiler_gir_policy` (32 flows, 6,055 B), `compiler_gir_lowering` (44 flows, 5,779 B)
  - Slice 6 (`d4c68839b`): `compiler_wat_policy` (50 flows, 6,920 B), `compiler_wasm_encode` (24 flows, 3,748 B)
  - Slice 7 (`66f623152`): `compiler_runtime_policy` (58 flows, 8,627 B), `compiler_interpreter_ops` (26 flows, 5,903 B)
  - Slice 8 (`3c02f72be`): `compiler_driver_policy` (14 flows, 1,793 B), `compiler_self_hosted_fixpoint` (13 flows, 1,627 B)
  - Stage 2 foundation modules: `compiler_pipeline_policy` (10 flows, 1,021 B), `compiler_diagnostics_policy` (9 flows, 870 B), `compiler_fixpoint_policy` (6 flows, 830 B)
- **Current IR contract:** `GIR_SCHEMA_VERSION = "fungi.gir.v1"` in `packages/fungi/core/core-compiler/host/gir.mjs`.

### 1.2 Why `.fungi` v2 and GIR v2 Must Be Co-Designed Before Phase 3 Memory Work

Building Galerina Memory on `.fungi` v1 + GIR v1 would force host-side workarounds that must be discarded once v2 lands. Across the non-compiler migrations and `core-compiler` Slices 1–8, five structural v1 limitations repeatedly surfaced:

1. **Unchecked staging integers instead of governed handles:** Every byte-scanning flow takes raw `(base: Int, len: Int)`, repeats `len < 0`, `len > 65536`, and `Slice.inBoundsK3` checks, and cannot write back structured output into a governed buffer.
2. **Host-discipline secret custody:** Secret/token/HMAC zeroization currently lives in JavaScript `finally { mem.fill(0, base, base + len) }` blocks rather than compiler-emitted exit-path erasure (leaving M05 consumer-copy custody open).
3. **Conservative `i32` interval widening (`FUNGI-INT-OVF-002`):** Compound `&&`/`||` guards, relative upper bounds (`dot >= len - 1`), loop `mut` accumulators, and interprocedural helper returns widen to full `i32`, forcing wrapper boilerplate (`addPos`, `subPos`, `stickyDiffFlag`).
4. **No multi-module WASM linking or structured value returns:** Pure helper flows are duplicated across `.fungi` files, and span/status returns split into multiple WASM calls or bitmasks.
5. **IR/backend coupling:** `fungi.gir.v1` has no first-class region/capability edges, constant-time/bitwise opcodes, hardware/thermal/fuel envelopes, or native AOT lowering target.

**Zero-trust sequencing decision:** Co-design `.fungi` v2 and canonical `fungi.gir.v2` as a **single coupled specification**, deliver them in machine-verified vertical slices (V2-1 through V2-5), and then build Phase 3 Memory directly on v2 so pointer bounds, owner-issued generations (M03), exit-path secret zeroization (M05), and bounded retention ceilings (M08) are compiler- and IR-enforced from day one.

### 1.3 Non-Negotiable Zero-Trust Invariants (Preserved Across v1 -> v2)

Every design choice in this specification follows the zero-trust option:

- **K3 Kleene logic (`+1` ALLOW / `0` UNKNOWN / `-1` DENY):** Fail closed at every boundary; `UNKNOWN` is withheld and never silently coerced to `ALLOW`.
- **No `NULL`, no `NaN`, no `try`/`catch`/`throw`, no `elseif`/`else if`/`elif`:** Every failure, absence, or refusal is an explicit typed outcome.
- **Mandatory explicit exits:** Every control-flow branch, `match` arm, and bounded loop has a statically verified terminal exit or explicit continuation; `match` ends with a non-granting wildcard `_ => return ...`.
- **No ambient capabilities:** All host interactions cross typed, non-granting capability ports; observation cannot grant execution authority.
- **Deterministic builds & zero-import default:** Pure policy/compiler/math modules emit zero-import WASM or deterministic native AOT artifacts with byte-identical canonical hashes.
- **Independent verification of external proof artifacts:** Following `docs/architecture/k3-interval-certificate-b6-2026-12-21.md` (`galerina.k3.interval-certificate.v1`), external solver outputs (Z3, SymPy, Lean) are untrusted hints (`UNKNOWN`) until independently re-checked by trusted `.fungi` / GIR verifiers.

---

## 2. `.fungi` v2 Language Contract

### 2.1 Complete Traceability Matrix: Slice 1–8 & Migration Friction -> v2 Resolution

| Source (Logged in `docs/architecture/fungi-v2-ideas-and-examples.md`) | Observed v1 Friction | `.fungi` v2 + GIR v2 Resolution |
|---|---|---|
| Pre-compiler migrations (`data-json`, `auth`, `core-compute`, `core-security`, etc.) | Raw `(base, len)` integer staging, manual `65536` bounds checks, read-only slices, host `finally` zero-scrubbing, `isBinaryFlag` boilerplate, duplicated ASCII matchers | `Region<R>`, `ReadSlice<T, R>`, `WriteSlice<T, R>`, `SecretBuf<N, R>` with exit-path zeroization, first-class `K3`/`Flag` boundary types, `match_bytes` / `match_utf16` |
| `devtools-kb-graph` | Missing `Int -> Int64` widening (`i64.extend_i32_s`); hard-coded 100,000-iteration `while` fuel cap forcing two-level 65,536-window loops; two-call span queries | Explicit `Int64.fromInt(x)`, WASM/AOT multi-value tuple returns `-> (Int, Int)`, contract-declared bounded `budget { fuel }` + windowed scan combinator |
| `devtools-pci` | `if` inside `while` tripped `FUNGI-EXIT-TRUE`/`FALSE`; no cross-module static linking of pure `.fungi` helpers in standalone WASM | Structured `else { continue }`, pure expression-oriented `if`/`select`, deterministic static linking of imported pure `.fungi` flows into zero-import WASM/AOT |
| `tools-benchmark` | Cross-flow & loop-accumulator `i32` range widening (`FUNGI-INT-OVF-002`); escaped `\"` rejected in `contract { intent { "..." } }` | Refined integer types `Int[min..max]`, interprocedural range summaries, standard `\"` escape support in `intent` string literals |
| **Slice 1** (`compiler_lexer_vocab`, `compiler_lexer_scan`) | `while`-loop `mut` index widening (`addPos`/`subPos`/`hexAccum` wrappers); 142 flows / 2,283 lines of UTF-16 keyword matchers | Loop-invariant interval preservation for bounded `mut` indices; compile-time `match_utf16` / `match_bytes` prefix-length tries |
| **Slice 2** (`compiler_k3_verdict`, `compiler_effect_policy`, `compiler_governance_policy`) | Bitwise `&` refused on pure V_DPM capability masks (forcing 31-step `/ 2` / `% 2` loops); repeated UTF-16 vocabulary matchers | Pure `CapMask` / `BitOps32` intrinsics (`CapMask.isSubset`, `CapMask.isMonotoneClear`, `BitOps32.and`/`shrA`/`shrU`) isolated from secret-tainted values; shared `match_utf16` tables |
| **Slice 3** (`compiler_parser_policy`, `compiler_syntax_safety`) | Interprocedural return-value interval loss (`bitVal`, `unitAt` widened to full `i32`); `FUNGI-EXIT-AUTH` rejected wildcard `_ => return 1` on non-K3 enum tables | Explicit return-range contracts (`-> Int[0..1]`, `-> Int[-1..65535]`) propagated at call sites; nominal separation of `K3` verdict types vs closed `Enum` types |
| **Slice 4** (`compiler_type_policy`, `compiler_value_state`) | Compound `&&` guard (`cu >= 65 && cu <= 90`) did not narrow `cu`; relative upper-bound guard (`dot >= len - 1`) did not narrow `dot` against `len <= 128` | `narrowByCondition` v2 splits `&&` on positive branch and propagates linear offset bounds (`x < y - k`, `x >= y - k`) |
| **Slice 5** (`compiler_gir_lowering`) | User locals `p0..p3` collided with synthetic WAT parameter slots `$p0..$p3`, triggering `FUNGI-EXIT-LOWER` | Hygienic GIR/WAT local namespacing (`$param_0` vs `$local_p0`) guaranteed disjoint by construction |
| **Slice 6** (`compiler_wat_policy`, `compiler_wasm_encode`) | Early-exit guards inside `while` tripped `FUNGI-EXIT-FALSE`; signed LEB128 synthesized via `v % 128` / `v / 128` without arithmetic right shift | Explicit `if cond { return -1 } else { continue }` in bounded `while`; pure `BitOps32` / `Codec` shift-and-mask intrinsics |
| **Slice 7** (`compiler_runtime_policy`, `compiler_interpreter_ops`) | Global reserved keyword `target` collided with VM/IR parameter names; conditional `mut` updates inside `while` tripped `FUNGI-EXIT-TRUE`/`FALSE`; compound `||` early-exit guards (`len < 0 || len > 512`) did not narrow fall-through | Contextualize build-header keywords (`target`); pure expression-oriented `let x = if c { a } else { b }`; De Morgan `||` fall-through intersection in `narrowByCondition` |
| **Slice 8** (`compiler_driver_policy`, `compiler_self_hosted_fixpoint`) | Mutated loop accumulators (`diffCount = diffCount + byteMismatchFlag(...)`) widened to full `i32` (`[-4294967296, 4294967294]`); manual byte-equality loops | Bounded loop-accumulator inductive proofs + return-range contracts (`-> Int[0..1]`); pure constant-scan `Slice.equals(a, b)` intrinsic |

### 2.2 Memory Protocols & Capability-Safe Pointers/Regions

To unblock M03, M05, M08, and M01–M20 directly in the language without host JS workarounds, `.fungi` v2 introduces affine region-governed memory:

1. **Scoped Regions (`Region<R>`) and `withRegion`:**
   - Every allocation belongs to a statically named region `R` with a compile-time byte ceiling and retention budget:
     ```text
     withRegion arena: Region<R, max_bytes: 65536, max_handles: 256, scrub: mandatory> {
       ...
     } -> Verdict
     ```
   - Region exit deterministically invalidates all handles bound to `R` and emits mandatory scrub passes for any region marked `scrub: mandatory` or containing `secret` allocations across **every** exit path (`+1`, `0`, `-1`, or budget refusal).
2. **Capability-Safe Pointers & Slices (`CapPtr<T, R, Perm>`, `ReadSlice<T, R>`, `WriteSlice<T, R>`):**
   - `Perm` is a compile-time permission lattice: `Read`, `Write`, `ReadWrite`, `ConsumeOnce`.
   - Every `CapPtr<T, R, Perm>` carries a unified owner-issued tuple `(arena_id: U32, slot: U32, generation: U64)` in GIR v2 (directly closing M03's divergent `.fungi`/Rust/TS generation counters). Generation counters are strictly monotonic 64-bit non-wrapping identifiers; generation exhaustion fails closed to `K3 -1` and quarantines the slot.
   - `ReadSlice<U8, R>` and `WriteSlice<U8, R>` carry proven `(base, len)` bounds in the type system, eliminating manual `len < 0`, `len > 65536`, and `Slice.inBoundsK3` guards while allowing safe write-back (`Slice.writeU8/I32/I64`) into governed output buffers.
3. **Affine Ownership & Bounded Retention (M08):**
   - Consuming a `ConsumeOnce` handle transitions its value state to `Consumed`; any subsequent use is a compile-time type/value-state error and a runtime K3 `-1` refusal at host boundaries.
   - Consumed handles and stuck-byte quarantined slots are accounted against explicit region ceilings (`max_consumed_handles`, `max_quarantine_bytes`), matching the M18/M19 split recorded in `docs/TODO.md`.

### 2.3 Zero-Trust Security, K3 Semantics & Ergonomic Fixes

- **Nominal `K3` and `Flag` Boundary Types:** `K3` (`+1` / `0` / `-1`) and `Flag` (`0` / `1`) become distinct nominal types separate from `Int` and closed `Enum` types. At WASM/AOT module entry, out-of-domain wire values automatically fail closed to `K3 0` (`UNKNOWN`) or `Err` before the flow body executes, eliminating per-flow `isBinaryFlag` guards. `FUNGI-EXIT-AUTH` enforces non-grant wildcards on `K3`/authorization flows while closed `Enum` tables fail closed to an explicit `Unknown` variant.
- **Pure Expression-Oriented Conditionals & Loop Continuations:**
  - Pure value-producing conditional: `let next = if cond { exprA } else { exprB }` (both arms must be pure, effect-free expressions of identical type; control-flow `if` statements still require explicit dual-path exits).
  - Explicit loop continuation inside bounded `while`: `if cond { return -1 } else { continue }` preserves explicit-exit governance without extracting single-line step helpers.
- **Hygienic Local Namespacing:** GIR v2 and WAT/AOT lowering namespace parameters as `$param_<idx>_<name>` and user locals as `$local_<scope>_<name>`, making the Slice 5 `$p0..$p3` collision structurally impossible.
- **Contextual Keywords:** Build-header keywords (`target`, `budget`, `profile`) are contextual to top-level headers/clauses and permitted as parameter and local identifiers inside flow bodies.
- **Multi-Module Static Linking & Helper Tier Enforcement:** Pure `.fungi` module imports link deterministically at compile time into a single zero-import WASM or native AOT artifact with topological cycle rejection. Package-level standard imports resolve core TCB packages to `@galerina/core-helpers` and user app packages to `@galerina/fungi-helpers`, statically rejecting any mutable module state, host I/O, secret leakage, or cross-tier authority coupling.
- **Closed-Vocabulary Compile-Time Matchers:** `match_bytes` and `match_utf16` lower to deterministic length-partitioned prefix tries in GIR v2, replacing thousands of lines of hand-unrolled `Slice.readU8` chains while preserving zero-import execution and immunity to JS prototype-chain keys.
- **Multi-Value Tuple Returns & Value Structs:** Pure flows may return immutable value tuples `-> (K3, Int, Int)` or zero-heap value structs, lowered to WASM multi-value returns or native AOT registers.

### 2.4 Interval & Overflow Analysis (`FUNGI-INT-OVF-002` v2)

`FUNGI-INT-OVF-002` v2 upgrades the abstract domain from single-comparison intervals to **relational-assisted interval narrowing with interprocedural summaries**:

1. **Compound Boolean Narrowing (`&&` and De Morgan `||`):**
   - Positive `then` branch of `A && B` intersects the narrowings of `A` and `B`.
   - Fall-through after an early-exit `if A || B { return ... }` intersects the narrowings of `!A` and `!B` (De Morgan's law), so `if len < 0 || len > 512 { return -1 }` narrows `len` to `[0, 512]` automatically.
2. **Linear Offset Upper/Lower Bounds:**
   - Comparisons of the form `x < y - k`, `x <= y - k`, `x >= y - k` (for constant `k`) narrow `x` against `y`'s proven interval `[y_lo, y_hi]` (e.g., `len <= 128` + `if dot >= len - 1 { return 0 }` narrows `dot` to `<= 126`, proving `dot + 1 <= 127`).
3. **Refined Integer Contracts & Interprocedural Summaries:**
   - Parameters and return types accept closed range refinements `Int[min..max]` (e.g., `flow byteMismatchFlag(a: U8, b: U8) -> Int[0..1]`).
   - Call sites inherit the callee's proven return interval instead of widening to `[-2147483648, 2147483647]`.
4. **Bounded Loop-Accumulator Inductive Proofs:**
   - Given a bounded `while idx < N` loop with proven iteration cap `M` and monotonic step `acc = acc + delta` where `delta in [d_lo, d_hi]`, the analyzer proves `acc in [acc_0 + M * min(0, d_lo), acc_0 + M * max(0, d_hi)]`. If the resulting interval fits in `i32`, `FUNGI-INT-OVF-002` passes without wrapper helpers; if unproven, it fails closed.
5. **Certificate-Backed Discharge:**
   - When an interval obligation exceeds the built-in linear analyzer, an offline solver (`z39`) may emit a `galerina.k3.interval-certificate.v2` artifact. Per `docs/architecture/k3-interval-certificate-b6-2026-12-21.md`, the solver's claim alone is `UNKNOWN`; the trusted `.fungi` verifier independently re-checks the BigInt bounds and SHA-256 preimage before accepting `+1`.

### 2.5 Pure Binary/Bitwise & Slice Intrinsics

To resolve Slice 2, Slice 6, and Slice 8 friction without weakening the crypto-on-core boundary:

- **`BitOps32` / `BitOps64`:** Pure, trap-free intrinsics (`and`, `or`, `xor`, `not`, `shl`, `shrU`, `shrA`, `rotl`, `rotr`) with shift counts masked or statically proven in `[0..31]` / `[0..63]`. Forbidden on `secret`-tainted values unless invoked through an audited constant-time `CryptoCore` or `PQ` module.
- **`CapMask` (`BitSet32`):** Dedicated pure V_DPM capability algebra (`CapMask.isSubset(obs, dec)`, `CapMask.isMonotoneClear(before, after)`, `CapMask.union`, `CapMask.intersect`), lowering to O(1) machine/WASM bitwise ops.
- **`Codec`:** Pure deterministic LEB128/ULEB128/SLEB128 and fixed-endian framing intrinsics for WASM, GIR, and protocol serialization.
- **`Slice.equals(a, b)` & `Slice.ctEq(a, b)`:**
  - `Slice.equals(a: ReadSlice<U8, R1>, b: ReadSlice<U8, R2>) -> K3`: deterministic full-length scan returning `+1` (equal), `-1` (not equal), or `0` (invalid/untrusted slice).
  - `Slice.ctEq(a, b) -> K3`: guaranteed constant-time XOR-accumulate comparison (no early-exit branch, marked `no_short_circuit` in GIR v2 so AOT backends cannot introduce timing branches).

### 2.6 Post-Quantum Security Primitives

- **Secret Value-State Taint & Zeroize-on-Drop:** `SecretBuf<N, R>` and `SecretLease<T, R>` carry a non-erasable `Secret` value state. The compiler rejects: (a) branching on secret bytes, (b) using secret bytes as array/table indices, (c) copying a `SecretBuf` without an explicit audited custody transfer, and (d) exiting any flow without emitting a barrier-protected `gir.scrub` (`volatile_zeroize` in native AOT / `memory.fill 0` in WASM).
- **Fixed-Size Bounded Arrays for Lattice & Hash-Based PQ:** `Bytes<N>` and `Int32[N]` with compile-time constant `N` (e.g., Kyber/ML-KEM polynomial rings `Int32[256]`, ML-DSA matrices, SHA-256/SHA-3 state blocks) allow zero-overhead stack/region allocation and statically eliminated bounds checks in GIR v2 Native AOT.
- **Crypto-Agile Non-Granting Ports:** Typed PQ capability ports (`port pq_kem`, `port pq_sign`, `port hash_domain`) require explicit algorithm pinning and domain separation strings; algorithm downgrade or unknown OID fails closed to `K3 -1`.

### 2.7 Hardware Compatibility, Soft Limits & Thermal Envelopes

Grounded in `docs/architecture/core-passive-hardware-management-2026-12-23.md` and the Bitcoin/compute thermal governance rules in `docs/TODO.md`, `.fungi` v2 makes hardware envelopes first-class flow and module contracts:

```text
budget {
  fuel: 1000000,
  mem_bytes: 16777216,
  temp_pause_c: 75,
  temp_resume_c: 70,
  temp_hard_stop_c: 90,
  cpu_cap_pct: 50,
  telemetry_max_age_ms: 5000
}
```

- **K3 Thermal & Freshness Gate:** Every budgeted compute loop checks an injected, non-granting `ThermalTelemetry` snapshot at deterministic safepoints:
  - Missing, stale (`age_ms > telemetry_max_age_ms`), or out-of-range sensor reading -> `K3 0` (`UNKNOWN`) -> immediate clean pause/refusal (fail closed).
  - `temp_c >= temp_hard_stop_c` -> `K3 -1` (`DENY`) -> immediate clean exit + scrub.
  - `temp_c >= temp_pause_c` -> transition to paused state until `temp_c <= temp_resume_c` (hysteresis enforced statically: `temp_resume_c < temp_pause_c < temp_hard_stop_c`).
- **Fuel & Memory Ceilings:** Replaces v1's hard-coded 100,000-iteration trap with contract-declared, statically verified fuel budgets that yield an explicit `K3 0` / `BudgetExhausted` exit instead of an unrecoverable WASM `unreachable` trap.

---

## 3. GIR v2 IR & Native AOT Backend Contract

### 3.1 Schema Versioning & v1 -> v2 Compatibility Gate

- **Canonical Schema Identifier:** `GIR_SCHEMA_VERSION = "fungi.gir.v2"` (major version `2`), paired with a strict BK-4/A4 schema gate in the GIR validator:
  - `"fungi.gir.v1"`: accepted only on the legacy v1 WASM/interpreter compatibility path; rejected (`K3 -1`) by GIR v2 Native AOT and v2 region/secret passes unless explicitly upgraded through a deterministic, lossless `gir_v1_to_v2` translator that injects explicit default envelopes and marks legacy slices as untrusted raw views.
  - `"fungi.gir.v2"`: required for all v2 features (regions, `CapPtr`, `SecretBuf`, `BitOps32`, `budget` envelopes, SIMD, multi-module link tables).
  - Any unknown or missing `schemaVersion`: fails closed (`K3 -1`).
- **Language-Neutral Canonical Representation:** Per `docs/TODO.md`, `fungi.gir.v2` is decoupled from `.fungi` surface syntax so future frontends (e.g., a checked C subset) can target the same zero-trust GIR v2 verifier, SLIDE, and `lyth-weaver` adapters.
- **Canonical Hashing:** Every GIR v2 module serializes in deterministic canonical order (sorted link tables, sorted flow IDs, normalized integer literals, no timestamps/host paths) and carries a SHA-256 canonical digest verified end-to-end across self-hosted fixpoint stages.

### 3.2 GIR v2 IR Node Families

| GIR v2 Node Family | Core Opcodes / Attributes | Zero-Trust Invariant Enforced |
|---|---|---|
| **Region & Capability Ops** | `gir.region.enter`, `gir.region.exit`, `gir.cap.alloc`, `gir.cap.derive_slice`, `gir.cap.check_gen`, `gir.cap.consume`, `gir.scrub` | Static domination of `enter`/`exit`, non-wrapping 64-bit generation check (M03), mandatory `gir.scrub` on all exit edges of `secret` regions (M05), bounded quarantine/consumed counters (M08) |
| **K3 & Explicit-Exit Control** | `gir.k3.const`, `gir.k3.gate`, `gir.select.pure`, `gir.match.bytes`, `gir.loop.bounded`, `gir.exit` | Every CFG path terminates in `gir.exit`; no implicit fall-through; `gir.select.pure` forbids side effects |
| **Refined Arithmetic & BitOps** | `gir.i32.checked_add/sub/mul`, `gir.i32.proven_add/sub/mul` (requires attached range proof), `gir.i64.extend_i32_s`, `gir.bit32.*`, `gir.capmask.*`, `gir.codec.leb128` | Eliding runtime overflow traps is permitted **only** when the trusted verifier discharges the range obligation (`+1`) |
| **Constant-Time & PQ Ops** | `gir.ct.eq`, `gir.ct.select`, `gir.array.fixed_load/store`, `gir.port.call` | Marked `no_branch_fold` / `no_timing_speculate`; secret taint never enters branch conditions or dynamic indices |
| **Budget & Hardware Envelopes** | `gir.budget.decl`, `gir.budget.fuel_tick`, `gir.budget.thermal_check`, `gir.budget.mem_check` | Every loop back-edge carries a `fuel_tick` and bounded safepoint; stale telemetry or threshold breach exits cleanly without trapping |
| **Admitted SIMD & Hardware Intrinsics** | `gir.simd.v128.*`, `gir.simd.v256.*` (AVX2), `gir.hw.sha256_round` (SHA-NI) | Feature-gated by immutable target capability profile; automatic deterministic scalar fallback when hardware feature is absent or K3-unverified |
| **Multi-Module Link Table** | `gir.link.import_pure`, `gir.link.export`, `gir.link.digest_pin` | Acyclic static dependency graph; every imported pure module pinned by canonical GIR SHA-256 digest; zero ambient host imports |

### 3.3 Native AOT Lowering Architecture

Inspired by Wasmtime/Cranelift's deterministic, sandboxed AOT compilation model (referencing `D:\AGENT-git-helpers\wasmtime`) while enforcing Galerina's zero-ambient-authority rules:

1. **Lowering Pipeline:**
   `[.fungi v2] -> AST -> Type/Value-State/Interval/Secret Checker -> Canonical GIR v2 (verified + hashed) -> { Backend A: Zero-Import WASM | Backend B: Native AOT (x86-64 Windows/Linux, ARM64) }`
2. **Backend B (Native AOT) Architecture:**
   - **Codegen engine:** Cranelift-style SSA lowering (or LLVM restricted to deterministic pass pipeline) consuming **only** verified canonical `fungi.gir.v2`.
   - **Zero runtime bounds checks on proven fixed arrays:** When `Bytes<N>` / `Int32[N]` indices are statically proven in `[0..N-1]` by `FUNGI-INT-OVF-002` v2 (and re-checked at the GIR v2 boundary), AOT emits direct indexed loads/stores with zero branch overhead.
   - **Deterministic fuel & thermal safepoints:** Mirrors Wasmtime's epoch-interruption and fuel-metering model — loop back-edges decrement a register-resident fuel counter and check an atomic read-only epoch/thermal-state word, exiting cleanly to a K3 refusal trampoline on exhaustion or thermal pause.
   - **Constant-time preservation:** `gir.ct.eq` and `gir.ct.select` lower to branchless `cmov` / bitwise mask sequences with compiler optimization barriers (`black_box` / volatile barrier) so the backend cannot reintroduce secret-dependent branches.
   - **Admitted hardware intrinsics:** `AVX2` and `SHA-NI` (x86-64) or `NEON` / `SHA2` (ARM64) are admitted only inside pure, bounded kernels with differential parity against the scalar WASM reference twin (enforcing `#13` from `docs/TODO.md`).
   - **Reproducibility:** Native AOT builds strip timestamps, absolute paths, and non-deterministic parallel codegen ordering, producing byte-identical object/library hashes across repeated builds.

### 3.3 Current Implementation State & Cross-Repository GIR v2 Schema Boundary

As of 2026-12-27 on `main`, Galerina's `packages/fungi/core/core-compiler` ships **27** zero-import WASM modules (**1,172** exported flows, **186,585** total WASM bytes, **0** WASM imports), including the five v2 policy modules and their host contracts:

- **Slice V2-1 (implemented):** `src/compiler_gir_v2_policy.fungi` + `host/gir-v2.mjs` (`GIR_V2_SCHEMA_VERSION = "fungi.gir.v2"`, dual v1/v2 BK-4/A4 schema gate, 7-family node-invariant validator, hardware/thermal/fuel budget envelope K3 gate, lossless `gir_v1_to_v2` upgrader / v2-to-v1 downgrader, and canonical SHA-256 hasher).
- **Slice V2-2 (implemented policy/lowering):** `src/compiler_v2_lowering_policy.fungi` + `host/branch-exit-lowering.mjs`.
- **Slice V2-3 (implemented policy/contract):** `src/compiler_v2_memory_link_policy.fungi` + `host/v2-memory-link.mjs`.
- **Slice V2-4 (implemented policy/contract):** `src/compiler_v2_pq_thermal_policy.fungi`, `src/compiler_v2_aot_policy.fungi` + `host/v2-aot-contract.mjs`.
- **Slice V2-5 (pending):** Native AOT machine-code backend (Cranelift-style SSA) and cross-backend differential parity against the WASM twin.

#### Cross-Repository Schema Alignment (Non-Breaking Boundary)

| Repository | Active GIR / Execution Schema Identifiers | Role in the Pipeline |
|---|---|---|
| **Galerina** (`packages/fungi/core/core-compiler/host/gir-v2.mjs`) | `fungi.gir.v2` (dual-supported alongside `fungi.gir.v1`) | Canonical, language-neutral, versioned semantic IR boundary emitted and verified by the compiler. |
| **SLIDE** (`src/v2b-effect-gir.mjs`, `src/v2c-general-executor.mjs`, `src/v2-int64-gir.mjs`, `src/checked-fungi-string-membership-compiler.mjs`, `src/gir-native-provider-call.mjs`) | `slide.semantic.executable-gir.v2`, `slide.gir.semantic.v2`, `slide.gir.int64.v2`, `slide.gir.int64-execution.v2`, `slide.semantic.executable-gir.string-match.v1`, `slide.semantic.executable-gir.string-membership.v1`, `slide.semantic.executable-gir.string-pair-membership.v1`, `slide.gir.semantic.v2c-native-provider-call.v1` | Downstream executable GIR profiles and admission/execution contracts. |
| **`lyth-weaver`** | Connects via SLIDE's producer/admission boundary (`slide.object-producer.v1` / physical `.slide` objects and SLIDE executable GIR profiles) | Independent consumer/admission layer over SLIDE artifacts rather than a direct consumer of `fungi.gir.v2`. |

**Non-breaking boundary rule:** Galerina's `fungi.gir.v2` remains the canonical, language-neutral, versioned semantic IR boundary. SLIDE's `slide.*` identifiers remain downstream execution/profile schemas bridged by explicit, version-gated adapters; neither repository makes breaking schema changes to collapse the two namespaces.

---

## 4. Memory Architecture Readiness Contract (Phase 3 Unblock)

Phase 3 Galerina Memory work (closing M01–M20 and unifying cross-repo ownership across Galerina, SLIDE, and `lyth-weaver`) directly depends on the following `.fungi` v2 + GIR v2 deliverables:

| Open Memory Requirement | v1 Blocker | v2 Primitive That Unblocks It |
|---|---|---|
| **M03** Unified owner-issued allocation/generation identity | Divergent `.fungi` slot counter, Rust `u64` insert counter, and TS name lookup | GIR v2 `CapPtr<T, R, Perm>` tuple `(arena_id, slot, generation: U64)` enforced uniformly across `.fungi` v2, Rust worker, and host ABI |
| **M05** Operation-based secret custody & exit-path zeroization | Host JS `try/finally { mem.fill(0) }`; untracked consumer copies | `SecretBuf<N, R>` + `SecretLease` + compiler-emitted `gir.scrub` on every CFG exit edge |
| **M08 / M18 / M19** Bounded consumed-handle & quarantine retention | Unbounded or manually tracked retention across restarts | Region-declared `max_consumed_handles` and `max_quarantine_bytes` checked by `gir.budget.mem_check` |
| **M01–M20** Full lifecycle & deterministic rollback/refusal | Exception-based host journal handling; raw `(base, len)` staging | Explicit-exit typed `Region` outcomes (no exceptions), writable `WriteSlice<U8, R>` for journal/arena records, deterministic `K3` refusal propagation |
| **Memory Graph / Provenance Indexing** | Multi-call span queries and 100k flat-loop trap on multi-MB indexes | Multi-value tuple returns, windowed `budget { fuel }` scans, and immutable provenance tags attached to `Region` handles |

**Hard Phase 3 Gate:** Phase 3 Memory implementation begins only after Slices V2-1 through V2-3 pass machine-verifiable parity, differential, and M03/M05/M08 contract tests.

---

## 5. Helper Tooling Integration (`D:\AGENT-git-helpers`)

Local formal-methods, symbolic-math, and AOT reference repositories are cloned under `D:\AGENT-git-helpers`. Under Galerina's zero-trust architecture, **no external tool is placed inside the runtime TCB**; every helper operates offline/read-only during design, proof generation, or differential oracle testing, and its claims must be independently re-checked by trusted `.fungi` / GIR verifiers:

| Local Repo (`D:\AGENT-git-helpers`) | Concrete Role in `.fungi` v2 + GIR v2 | Zero-Trust Boundary Rule |
|---|---|---|
| **`z39`** (Single-binary Z3 SMT CLI + MCP) | Encode `FUNGI-INT-OVF-002` v2 interval-narrowing rules (`&&`, De Morgan `||`, linear offsets `x < y - k`, loop accumulators) in `QF_LIA` to find counterexamples to soundness, verify K3 truth-table/state-machine exhaustiveness, and emit candidate `galerina.k3.interval-certificate.v2` proofs | Solver output enters as `UNKNOWN` (`0`); trusted `.fungi` certificate re-checker independently verifies BigInt bounds and SHA-256 preimage |
| **`symkit-mcp`** (SymPy symbolic math MCP with provenance) | Derive and dimensionally verify symbolic loop-accumulator bounds, region retention ceilings (M08/M18/M19), thermal hysteresis curves, and fixed-point/PQ polynomial bit-width bounds with immutable derivation provenance | Produces auditable mathematical derivations for specs and test vectors; never executed at runtime |
| **`lean-lsp-mcp`** (Lean 4 LSP MCP server) | Machine-check core soundness theorems for GIR v2 type preservation, affine region non-aliasing, K3 monotonicity (observation cannot grant), and mandatory `gir.scrub` dominance on all exit edges | Offline proof artifacts checked by Lean kernel; theorems mirror the exact GIR v2 spec |
| **`verus`** (Z3 deductive verifier for Rust) | Reference architecture and direct verification tool for any bounded Rust TCB component (e.g., Native AOT runtime trampoline, page-rounded memory owner, or worker arena) proving absence of panics, integer overflow, and use-after-free | Verifies Rust TCB code statically without adding runtime overhead; complements `#13` reference-twin testing |
| **`wasmtime`** (Bytecode Alliance Wasmtime + Cranelift) | Architecture reference for GIR v2 Native AOT lowering (Cranelift SSA, deterministic fuel metering, epoch-based thermal/timeout interruption, SIMD lowering) and differential execution oracle against zero-import WASM | Oracle/reference only; Galerina's GIR v2 AOT backend preserves zero-ambient-authority and byte-identical builds |
| **`optuna-mcp`** (Optuna optimization MCP) | Offline tuning of non-semantic AOT heuristics (unroll factors, tile sizes, prefetch distances) under strict thermal/fuel/CPU soft-limit constraints | Never alters semantics or K3 verdicts; every tuned candidate must pass bit-for-bit differential parity against the scalar WASM twin |

---

## 6. Phased Vertical-Slice Delivery Plan & Machine-Verifiable Exit Gates

Implementation proceeds in five strict vertical slices on `main` (keeping `<= 1` worktree and `<= 1` non-main branch per standing Git controls). Slices V2-1 through V2-4 policy/host contracts are implemented on `main` (see Section 3.3); Slice V2-5 (native AOT backend) remains pending owner sign-off on the open items in Section 7:

### Slice V2-1: GIR v2 Schema, Version Gate & Canonical Hash
- **Scope:** Define `GIR_SCHEMA_VERSION = "fungi.gir.v2"`, BK-4/A4 version gate, canonical JSON/binary serializer, SHA-256 canonical digest, and lossless `gir_v1_to_v2` upgrade adapter.
- **Exit Gate:** 100% of existing Stage 2 `core-compiler` tests (all 21 zero-import WASM modules) pass unchanged under v1 compatibility; v2 schema validator rejects malformed/unknown versions with `K3 -1`; byte-identical canonical hash across repeated runs.

### Slice V2-2: `FUNGI-INT-OVF-002` v2, Hygienic Locals, Ergonomics & `BitOps32`/`Slice.equals`
- **Scope:** Implement `narrowByCondition` v2 (`&&`, De Morgan `||`, linear offsets `x < y - k`), refined `Int[min..max]` return summaries, bounded loop-accumulator proofs, hygienic `$param_` / `$local_` namespacing, contextual `target`, pure expression-oriented `if`, `else { continue }`, `Int64.fromInt`, `\"` in `intent`, `BitOps32` / `CapMask` / `Codec`, and `Slice.equals`.
- **Exit Gate:** `z39` `QF_LIA` soundness check finds 0 counterexamples across all narrowing rules; differential corpus check against all existing `.fungi` files reports 0 regressions; Slice 1–8 boilerplate wrappers (`addPos`, `slebStepLow7`, `stickyDiffFlag`) demonstrably simplify with 0 `FUNGI-INT-OVF-002` warnings; 0 WASM imports preserved.

### Slice V2-3: Memory Regions, `CapPtr`, Deterministic Scrub-on-Drop & Static Multi-Module Linking
- **Scope:** Implement `Region<R>`, `CapPtr<T, R, Perm>` with 64-bit owner-issued generations (M03), `ReadSlice`/`WriteSlice`, `SecretBuf` exit-path `gir.scrub` (M05), bounded consumed/quarantine ceilings (M08), nominal `K3`/`Flag`/`Enum` boundary types, `match_bytes`/`match_utf16`, multi-value returns, and deterministic static linking of pure `.fungi` modules (enforcing `core-helpers` vs `fungi-helpers` TCB isolation).
- **Exit Gate:** Static CFG dominance verifier proves `gir.scrub` executes on 100% of exit paths (`+1`, `0`, `-1`) for every `SecretBuf`; adversarial tests confirm use-after-consume, generation mismatch, out-of-bounds write, and cross-tier TCB imports fail closed; 0 WASM imports preserved.

### Slice V2-4: Post-Quantum Constant-Time Primitives & Hardware/Thermal/Fuel Envelopes
- **Scope:** Implement `Slice.ctEq`, `gir.ct.select`, `Bytes<N>` / `Int32[N]` fixed-size arrays, secret-taint branch/index rejection, crypto-agile PQ capability ports, and first-class `budget { fuel, mem_bytes, temp_pause_c, temp_resume_c, temp_hard_stop_c, cpu_cap_pct, telemetry_max_age_ms }` lowering.
- **Exit Gate:** Taint analyzer rejects secret-dependent branches and table lookups; thermal hysteresis invariant (`resume < pause < hard_stop`) and stale-telemetry `UNKNOWN` refusal verified across fault-injection tests; fuel exhaustion exits cleanly with `K3 0` (0 `unreachable` traps).

### Slice V2-5: GIR v2 Native AOT Backend & Cross-Backend Differential Parity
- **Scope:** Lower verified canonical `fungi.gir.v2` to native machine code (x86-64 Windows/Linux, ARM64) with Cranelift-style SSA, statically elided fixed-array bounds checks, epoch/fuel thermal safepoints, branchless constant-time lowering, and admitted `AVX2`/`SHA-NI` intrinsics.
- **Exit Gate:** 100% bit-for-bit differential parity between Native AOT and zero-import WASM reference twin across compiler, crypto/PQ, memory-region, and compute/mining benchmarks (`#13`); deterministic byte-identical AOT build hashes; `anti-drift` exit 0.

### Phase 3 (Unblocked After V2-3/V2-5): Galerina Memory Architecture on `.fungi` v2 + GIR v2
- **Scope:** Build Galerina's unified memory owner, M01–M20 lifecycle verification, and cross-repo SLIDE/`lyth-weaver` memory integration natively on `.fungi` v2 regions, `CapPtr`, and `SecretBuf`.

---

## 7. Open Design Decisions for Owner Review

Remaining open design decisions for Slice V2-5 (Native AOT) and Phase 3 Memory:

1. **Native AOT Codegen Engine (Slice V2-5):** Confirm **Cranelift** (Rust-native, fast deterministic compilation, proven Wasmtime fuel/epoch model, smaller TCB) vs **LLVM** (heavier TCB, broader autovectorization) as the primary GIR v2 Native AOT backend. *Zero-trust recommendation:* **Cranelift primary** for minimal TCB and deterministic builds, with optional LLVM backend evaluated later only under strict differential parity against the WASM twin.
2. **External Solver Certificate Policy (`z39` in Slice V2-2):** Confirm that `z39`-generated interval certificates (`galerina.k3.interval-certificate.v2`) remain **strictly advisory** (always re-checked by the trusted `.fungi` BigInt verifier, never granting elision on solver output alone, matching `galerina.k3.interval-certificate.v1`). *Zero-trust recommendation:* **Yes — advisory + trusted re-checker only.**
3. **v1 -> v2 Migration Posture for Existing 21 `core-compiler` Modules:** Confirm whether existing v1 `.fungi` modules stay valid on a dual-schema (`fungi.gir.v1` / `fungi.gir.v2`) bridge during V2-1..V2-3 and migrate incrementally, or require a hard cutover at V2-3. *Zero-trust recommendation:* **Explicit version-gated dual support during V2-1..V2-3, retiring `fungi.gir.v1` only after V2-3 achieves a byte-identical self-hosted fixpoint.**
4. **Rust TCB Verification Scope (`verus`):** Confirm whether the thin Native AOT runtime trampoline and page-rounded memory owner should be written in a Verus-verified Rust subset from Slice V2-3/V2-5 onward. *Zero-trust recommendation:* **Yes — keep the Rust TCB minimal and Verus-verified for memory/overflow invariants.**
5. **Phase 3 Memory Start Gate:** Confirm starting Phase 3 Memory work immediately after **Slice V2-3** (once `Region`, `CapPtr`, `SecretBuf`, and static linking are green on zero-import WASM) in parallel with V2-4/V2-5, or waiting until **Slice V2-5** (Native AOT) completes. *Zero-trust recommendation:* **Unblock Memory core on WASM after V2-3** so M03/M05/M08 close early, then run Native AOT parity after V2-5.
