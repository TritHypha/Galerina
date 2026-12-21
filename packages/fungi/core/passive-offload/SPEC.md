# Galerina Passive Offload Governance & GPU-Shaping Specification

**Module:** `packages/fungi/core/passive-offload/src/passive_offload.fungi`  
**Compiled Target:** `wasm/passive_offload.wasm` (standalone pure-`.fungi` WASM, `0` strict `i32` overflow errors, `0` production effect errors)

---

## 1. Disjoint Return Codes

### Compute Tier Routing (`selectComputeTier`)
Routing refusal codes are strictly disjoint from K3 verification verdicts:
- `0` — **Tier 0:** Scalar CPU / WASM
- `1` — **Tier 1:** CPU SIMD (WASM `v128` / AVX2)
- `2` — **Tier 2:** Portable GPU Shaders (WGSL / OpenCL / SPIR-V)
- `3` — **Tier 3:** GPU Tensor Cores (FP16 / INT8 dense matrix; only when `workClass == 1`, `opKind == 2`, `hasTensorCore == 1`, and `workUnitsK >= 50,000`)
- `-10` — **`TIER_REFUSE_THERMAL`:** CPU hard thermal ceiling breached (`cpuTempC >= 75 °C`)
- `-11` — **`TIER_REFUSE_INVALID`:** Invalid or out-of-bounds input parameter

`workClass` replaces one universal KFLOP floor:

| `workClass` | Unit | SIMD floor | GPU floor | Tensor |
|---|---|---:|---:|---|
| `0` | elementwise kilo-elements | `64` | `1024` | never |
| `1` | arithmetic KFLOP | `200` | `1000` | `opKind == 2` and `>= 50,000` |
| `2` | memory KiB | `256` | `4096` | never |

`gpuPresent == 0` is a CPU-only host: GPU fields are not range-checked and tiers 2 and 3 are unreachable. `gpuPresent == 1` range-checks GPU fields. A present GPU with slowdown below `40 °C` is invalid (`-11`), which is a different outcome from a missing GPU.

GPU tier admission is fail-closed to the policy-legal governor. It requires `gpuTempC < min(75, gpuSlowdownTempC - 15)`. Equality `gpuTempC == gpuSlowdownTempC - 15` is refused whenever that ceiling is at or below `75 °C` (previously the router allowed that equality). Slowdown `40..48 °C` cannot host a legal governor taper: `maxTempC = slowdown - 15` leaves no `taperStart >= 30` with a band of at least `4 °C`, so those SKUs never select tier 2 or 3. The governor is unchanged.

### K3 Verification ABI (`verifyOffloadResult`)
- `1` — **ALLOW:** Full-output exact verification only. `authorityMode == 1`, `exactMode == 1`, `maxAbsErrorMicros == 0`, `comparedCount == totalCount >= 1`, `spotCheckCount == comparedCount` (a larger or smaller spot count is UNKNOWN, never ALLOW), kernel hash matched, fresh telemetry (`<= 2000 ms`), GPU peak temp `< min(75 °C, slowdownTempC - 15 °C)`, a legal governor taper (`slowdownTempC >= 49 °C`), power `<= 65%` TDP, utilization `<= 65%`, and zero fault throttle flags.
- `0` — **UNKNOWN (fail-closed):** Out-of-bounds inputs, stale telemetry (`> 2000 ms`), diagnostic mode (`authorityMode == 0`), partial compare (`comparedCount != totalCount`), bounded mode (`exactMode == 0`) that is inside tolerance, or `maxAllowedErrorMicros == 0` in bounded mode.
- `-1` — **DENY:** Kernel SHA-256 mismatch, numerical error violation (including a bounded-mode breach), GPU temp `>= min(75 °C, slowdownTempC - 15 °C)`, slowdown `40..48 °C` (no legal governor taper), power `> 65%` TDP, utilization `> 65%`, or active thermal/power fault throttle flags (`!= 0`). Diagnostic and partial checks still DENY on these positive failures, and they never return ALLOW.

---

## 2. Operational Energy Intensity (Not Full ISO/IEC 21031 SCI)

- `computeEnergyIntensity10uJ(avgPowerDeciW, elapsedTenthMs, functionalUnitsR)` computes fixed-point operational energy per functional unit in units of `10 uJ / unit` using overflow-free `i32` math (`max product 20,000 * 100,000 = 2,000,000,000 <= 2,147,483,647`). Positive power never truncates to `0` (tiny non-zero values clamp to `>= 1`).
- `isValidEfficiencyInput(baselineEnergy, offloadEnergy)` returns `1` if valid and `0` if invalid.
- `computeEfficiencyGainPct(baselineEnergy, offloadEnergy)` returns percentage operational energy reduction clamped to `[-10000, 100]`, with invalid sentinel `-999999` strictly disjoint from all valid outputs.
- **Standard boundary:** Full ISO/IEC 21031 SCI (`((E * I) + M) / R`) is **not claimed** until grid carbon intensity (`I`) and embodied emissions (`M`) are wired in.

---

## 3. Passive GPU-Shaping Layer (Canonical GIR -> SLIDE Contract)

To give both **CPU WASM `v128` SIMD** (Phase 28) and **GPU backends** (Phase 23) a passive structural advantage without hurting scalar execution or violating zero-trust semantics:

1. **Branchless 2-Bitplane K3 Lowering (`trit.bitplane`):**
   - Represent bulk K3 (`TRUE` / `FALSE` / `UNKNOWN`) vectors as two flat bitplanes `(pos, neg)`:
     - `(1, 0)` = `TRUE (+1)`
     - `(0, 1)` = `FALSE (-1)`
     - `(0, 0)` = `UNKNOWN` (maps cleanly to SLIDE internal ordered `0` and canonical wire `-128` at serialization boundaries)
     - `(1, 1)` = `INVALID` (fail-closed refusal via `k3_invalid_mask_v128` / warp ballot check)
   - Branchless bitwise ops (`MEET`: `posA & posB`, `negA | negB`; `JOIN`: `posA | posB`, `negA & negB`; `NEGATE`: swap `pos`/`neg`) eliminate GPU warp divergence, enable automatic NVIDIA Turing+ `LOP3.LUT` instruction fusion, and map 1:1 to WASM `v128.and` / `v128.or` (128 trits per instruction).
   - **Stored-verdict integrity rule:** Two-bit bitplane packing is strictly for **transient computation**; stored governance verdicts retain full integrity protection (content-addressed / authenticated envelopes) per Galerina TODO L6101–6114.
2. **Flat Structure-of-Arrays (SoA) Typed Buffers:**
   - Bulk numeric and trit arrays lower to contiguous flat typed buffers (`Float32Array`, `Int8Array`, `Uint8Array` bitplanes) rather than nested heap objects, yielding coalesced GPU memory reads, minimal PCIe marshaling overhead, and aligned `v128.load` / `v128.store` on CPU.
3. **`lockstep-pure` Effect-Checked GIR Loop Tagging:**
   - Pure, side-effect-free, bounded loops with uniform control flow are tagged `lockstep-pure` in Canonical GIR so SLIDE and `passive_offload.wasm` can passively route them to Tier 1 (WASM `v128`) or Tier 2 (GPU) when batch size clears amortization thresholds, while preserving strict `i32` overflow and effect checks.
4. **Shared Canonical GIR -> SLIDE Layer:**
   - Acceleration lives at the Canonical GIR / SLIDE boundary (Phase 28 WASM `v128` SIMD first, then Phase 23 WGSL/WebGPU), so future frontends (including C) inherit eligible SIMD/GPU lowering without duplicating governance or verification logic.
