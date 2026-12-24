# Core Galerina Passive Compute-Pacing Specification

**Modules:** `packages/fungi/core/compute-pacing/*.fungi`  
**Test Suite:** `packages/fungi/core/compute-pacing/tests/compute-pacing.test.mjs`  
**Status:** Core pure-`.fungi` zero-trust compute-pacing modules (zero TypeScript-freeze violations)

## 1. Why `D:\Bitcoinmining-5` Fell to 3.40% Active Duty

The read-only `D:\Bitcoinmining-5` review found only **122.313 s of 3,600.060 s (3.40%)** of the live hour was spent inside CPU batches. Active time counted only `pool.runRound` wall time, where each 4,096-nonce batch took about **4.7 ms**. The remaining ~3,477.7 s went to:

1. A **fixed 50 ms `coolingMs` sleep after every batch**, even while the CPU was completely cool (~1,311 s over 26,218 batches). Even in the cool window the active share peaked at only **9.85%**.
2. **4,092 thermal cooling-poll sleeps (>= 200 ms each)** (~818 s).
3. **Synchronous per-batch sensor reads and `getbestblockhash` RPC calls**, plus a warm-CPU smoothing cushion (~1.35 ks combined).

The pacing was inverted: tiny work units, fixed sleeps in the green thermal zone, and blocking I/O on the hot path.

## 2. Is 99% Active Duty Realistic?

**No — not as a whole-machine figure on a hardware-polite desktop.** 99% whole-machine utilisation implies a dedicated, isolated host with no OS headroom and no thermal cushion. The realistic, polite target is:

- **70–85% active duty inside each allocated worker thread**, and
- **45–50% total system CPU** (hard ceiling `targetSystemCpuPct <= 50`), with
- **at least one logical thread left free** (`minFreeThreads >= 1`) for Windows and the desktop.

Example: 16 logical threads, 50% system ceiling, 80% worker duty -> `floor(16 * 50 / 80) = 10` allocated worker threads, each running ~80% active instead of micro-stuttering one thread at 3.4%.

## 3. K3 Verdict ABI

Consistent with `gpu-governance` and `runtime-invariants`:
- `1` = `ALLOW` (fresh, healthy, within policy)
- `0` = `UNKNOWN` (fail-closed pause: stale, expired, unreadable, or invalid input)
- `-1` = `DENY` / `FAULT` (fail-closed rejection or policy breach)

Planner flows that return sizes/counts (`planTimeBudgetSliceUnits`, `planAllocatedWorkerThreads`) return `0` for "no dispatch / no allocation" on invalid input.

## 4. Five Passive Compute-Pacing Primitives

| # | Primitive | Pure `.fungi` Module | Exported Flows | Passive Guarantee |
|---|---|---|---|---|
| 1 | Decoupled async epoch & thermal snapshot reader | `async_epoch_thermal.fungi` | `validatePollCadenceK3`, `readAsyncSnapshotK3`, `admitWorkerBatchFromSnapshotK3` | One background supervisor polls tip + sensors every nominal **250..500 ms** with `maxSnapshotAgeMs` bounded (`>= 2 * pollIntervalMs`, `<= 2000 ms`). Workers read an in-memory snapshot `(snapshotEpoch, expectedEpoch, thermalVerdictK3, snapshotAgeMs, maxSnapshotAgeMs)` with no RPC/HWiNFO I/O. Fails closed: expired snapshot -> `UNKNOWN`; snapshot epoch behind expected (stale tip) -> `DENY`; snapshot ahead -> `UNKNOWN`; thermal `!= 1` -> thermal verdict. |
| 2 | Time-budgeted slice planner | `time_budget_slice.fungi` | `validateTimeBudgetPolicyK3`, `planTimeBudgetSliceUnits`, `validateBatchOverheadK3` | Sizes batches toward a target window: **CPU 50..100 ms** (max `<= 250 ms`), **GPU <= 20 ms**. Growth is clamped to **+25%** per adjustment; `measuredSliceMs > maxSliceMs` halves immediately (never below `minUnits`). `validateBatchOverheadK3` requires `overheadMs * 100 <= sliceMs * maxOverheadPct`, with the CPU budget capped at **2%** (GPU 5%). |
| 3 | Three-zone zero-sleep-when-cool thermal controller | `thermal_taper_controller.fungi` | `computeEffectiveTempC`, `validateThermalTaperPolicyK3`, `nextThermalHoldLatch`, `evaluateThermalTaperVerdictK3`, `planThermalSleepMs` | **GREEN** `effective < taperStartC` (e.g. `< 65 °C`): **0 ms sleep**, `ALLOW`. **YELLOW** `taperStartC..hardCapC` (e.g. `65..74 °C`): proportional sleep `0..maxTaperSleepMs`, `ALLOW`. **RED** `>= hardCapC` (e.g. `>= 75 °C`) or hysteresis hold latched while `> resumeTempC` (e.g. `> 70 °C`): `UNKNOWN/PAUSE` with bounded cooling-poll sleep. **Smoothed filter can only add cooling:** `effectiveTempC = max(rawTempC, filteredTempC)`. |
| 4 | Thread-quota & OS-headroom politeness planner | `thread_quota_politeness.fungi` | `validatePolitenessPolicyK3`, `planAllocatedWorkerThreads`, `validateThreadAllocationK3`, `computeProjectedSystemCpuPct` | `allocated = min(floor(logicalThreads * targetSystemCpuPct / targetWorkerDutyPct), logicalThreads - minFreeThreads)`. Policy requires `minFreeThreads >= 1`, `targetSystemCpuPct <= 50`, `targetWorkerDutyPct 70..85`. Rejects allocations exceeding OS headroom or whose projected system CPU (`allocated * duty / logicalThreads`) exceeds the ceiling. |
| 5 | Control-plane / hot-kernel chunking guard | `kernel_chunk_guard.fungi` | `validateChunkBoundsK3`, `validateControlPlaneOverheadK3`, `composeChunkAdmissionK3` | Keeps `.fungi`/WASM as the zero-trust control plane while contiguous SIMD/GPU chunks execute: chunk within `[minChunkUnits, maxChunkUnits]`; `controlMs * 100 <= totalMs * maxControlPct` with budget capped at **1%**. `composeChunkAdmissionK3` applies Strong Kleene fail-closed conjunction over chunk bounds, control overhead, async snapshot, thermal taper, `gpu-governance`, and `runtime-invariants` verdicts (`DENY` dominates; any non-`ALLOW` -> `UNKNOWN`). |

The host's long-lived passive worker session uses the same bounded background
cadence principle: `passive_dispatch_budget.fungi::validatePassiveSessionCadenceK3`
admits a 250..500 ms poll interval and a lease of at least two polls, capped at
2000 ms. The current host pins 250 ms polling and a 750 ms lease. A failed,
stale or non-ALLOW poll expires the lease and cancels the worker; worker
reservations remain held until the worker exits. Short CPU/GPU slices are
bounded by their 100/20 ms deadlines and check evidence at admission and
completion rather than issuing high-frequency sensor reads per slice.


## Runtime thermal thresholds

The `65 / 70 / 75 °C` figures above are an illustrative example of the three-zone controller. They are not the policy enforced at runtime.

`packages/fungi/core/hardware-sensor-plugin/index.mjs` enforces the live GPU taper policy of **60 °C taper start**, **62 °C resume**, and **70 °C hard cap** (`evaluateThermalTaperVerdictK3(..., 60, 62, 70, holdLatched, 25, 250)`).

Hysteresis latch state is persisted across readings by `nextThermalHoldLatch`. After a red-zone excursion (`>= 70 °C`), temperatures above the `62 °C` resume threshold stay held (`UNKNOWN`, `0`) until a valid reading is at or below `62 °C`. A missing or invalid reading latches the hold, so a later reading in the hysteresis band cannot resume work by itself.

Yellow-zone `planThermalSleepMs` delays are currently advisory. `passive-supervisor.mjs` does not insert those taper sleeps; it refuses or aborts when the verdict is not `ALLOW`.

## 5. Composition with `gpu-governance` and `runtime-invariants`

1. `async_epoch_thermal` consumes the thermal verdict produced by the supervisor path (`runtime-invariants/hardware_supervisor.fungi`, which aggregates CPU sensor and `gpu_governance.wasm::evaluateGpuTelemetryK3`), so a latched hardware fault reaches pacing as a non-`ALLOW` snapshot verdict.
2. `thermal_taper_controller` governs CPU worker cooling sleeps; GPU slices remain governed by `gpu_governance` (`<= 20 ms` slices, `>= 5 ms` duty gaps, longevity thermal cushion). `time_budget_slice` GPU mode mirrors the `<= 20 ms` cap.
3. `kernel_chunk_guard::composeChunkAdmissionK3` is the single admission point for a contiguous chunk. For CPU-only chunks the caller passes `gpuGovernanceVerdictK3 = 1` only when no GPU work is involved; any GPU chunk must pass the real `gpu-governance` verdict.
4. Privileged/live execution remains gated by `runtime-invariants/test_attestation_gate.fungi`; pacing primitives never relax attestation, supervisor, or receipt invariants.
5. Duty and rate reporting stays unit-safe through `runtime-invariants/tagged_metric_clocks.fungi`.

## 6. Verification

All five modules compile through Galerina's real pipeline (`parseProgram -> checkTypes -> checkI32OverflowRanges({ strictUnknownAsError: true }) -> checkEffects(..., "production") -> emitGIR -> buildWATModuleFromGIR("wasm-standalone") -> assembleWAT`) with 0 errors. The test suite covers positive, negative, and fail-closed cases, `INT32_MIN`/`INT32_MAX` extremes with 0 traps, cross-module integration, and anti-vacuity mutants.

Compiler note: strict i32 range analysis does not propagate bounds across flow calls, so callers re-check the relevant input bounds locally before arithmetic on values validated by a callee.
