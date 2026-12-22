# Core Galerina GPU Governance Specification

**Module:** `packages/fungi/core/gpu-governance/gpu_governance.fungi`  
**Test Suite:** `packages/fungi/core/gpu-governance/tests/gpu-governance.test.mjs`  
**Status:** Core pure-`.fungi` module (owner decisions 2026-12-19: `t1203u`, `t1204u`, `t1206u`; zero TypeScript changes)

## 1. Zero-Trust Architecture

Galerina treats every GPU as a **bounded, untrusted accelerator governed by pure `.fungi` WASM on the CPU**, never as a free-running loop or trusted compute boundary:

1. **Hardware-Longevity Thermal Cushion & Early Soft-Taper (`t1204u`):**
   - Galerina does **not** govern merely against the hardware throttle temperature.
   - Every GPU policy must enforce an explicit thermal safety cushion `minThermalMarginC >= 15 °C` below the card's reported SKU slowdown/throttle temperature (`maxTempC <= throttleTempC - minThermalMarginC`, e.g., `<= 68 °C` hard cap on an `83 °C`-slowdown RTX 2060).
   - Every policy must define an early soft-taper threshold (`taperStartTempC`, e.g., `60 °C`, with at least a `4 °C` taper band before `maxTempC`) where dispatch slices monotonically shrink and duty-cycle sleep gaps monotonically widen *long before* the card approaches throttling.
2. **Conservative Power, Utilization & Courteous Headroom:**
   - Configured power cap must stay `<= 65%` of the board power limit (`maxPowerW * 100 <= boardPowerLimitW * 65`).
   - Configured utilization ceiling must stay `<= 65%` (`maxUtilPct <= 65`).
   - Kernel dispatches are short and bounded (`1..20 ms`) with a mandatory inter-slice duty-cycle gap (`>= 5 ms`) so the desktop compositor and other services retain spare capacity and never hit Windows TDR.
3. **Fixed VRAM Committed-Arena Budget:**
   - Pre-allocated fixed VRAM budget (`budgetBytes`) with explicit desktop/system VRAM reserve (`reserveBytes`). Dynamic growth past the fixed budget or encroaching on the reserve is denied fail-closed.
4. **Untrusted GPU Output -> Independent CPU Verification:**
   - Every GPU output is treated as an untrusted candidate and must pass independent CPU verification (`cpuVerified == 1`), target/domain validation (`domainValid == 1`), and job freshness (`jobFresh == 1`) before admission.

## 2. Open-Standards Compliance Baseline (`t1206u`)

Future audits can deterministically verify Galerina GPU governance against the checks below. Full ISO/IEC 21031 SCI (`((E * I) + M) / R`) is **not** claimed: grid carbon intensity (`I`) and embodied emissions (`M`) are not wired. The energy figure is operational `E/R` only.

| Standard / Guideline | Reference | What Galerina Checks in `.fungi` WASM |
|---|---|---|
| **Operational energy intensity (E/R only; not ISO/IEC 21031 SCI)** | Same 10 µJ contract as `passive_offload.fungi` | `computeEnergyIntensity10uJ` returns `(avgPowerDeciW * elapsedTenthMs) / functionalUnitsR` in 10 µJ per functional unit. Positive power clamps away from a truncated 0. `auditOperationalEnergyBudgetK3` fails closed on a missing or over-budget intensity. |
| **NVIDIA NVSentinel / DCGM Thermal Margin** | https://docs.nvidia.com/nvsentinel/runbooks/gpu-thermal-margin | Per-SKU slowdown temperature margin (`minThermalMarginC >= 15 °C`, `maxTempC <= throttleTempC - minThermalMarginC`), zero active thermal/power throttle flags (`throttleFlags == 0`), and telemetry freshness timeout (`validateGpuThermalPolicyK3`, `evaluateGpuTelemetryK3`). |
| **BOINC Computing Preferences (Courteous Desktop Compute)** | https://github.com/BOINC/boinc/wiki/PrefsReference | Bounded dispatch slices (`<= 20 ms`), mandatory duty-cycle gaps (`>= 5 ms`), non-worker CPU load reserve (`nonWorkerCpuLoadPct <= maxNonWorkerCpuPct`, default `25%`), optional suspend-while-desktop-in-use, and VRAM reserve (`auditCourteousComputeK3`). |

## 3. K3 Verdict ABI

All K3 governance flows use the integer ABI:
- `1` = `ALLOW` (fresh, unthrottled, within longevity/courteous/operational-energy headroom, and verified)
- `0` = `UNKNOWN` (fail-closed pause / refuse admission: stale or invalid telemetry, missing reserve, or unverified candidate)
- `-1` = `DENY` (fail-closed backoff / reject: policy breach, throttle flag, over-cap, or failed verification)

## 4. Exported Pure `.fungi` Flows

| Flow | Purpose |
|---|---|
| `validateGpuThermalPolicyK3` | Enforces `minThermalMarginC >= 15 °C`, `maxTempC <= throttleTempC - minThermalMarginC`, and `30 <= taperStartTempC <= maxTempC - 4`. |
| `evaluateGpuTelemetryK3` | Fail-closed K3 gate over telemetry freshness, sensor sanity, thermal longevity policy, `<= 65%` board power cap, `<= 65%` util cap, `throttleFlags == 0`, and live ceilings. |
| `planGpuDispatchSlice` | Clamps slice to `[1, maxSliceMs <= 20]`, monotonically tapers above `taperStartTempC` and `80%` of `maxPowerW`, returns `0` (pause) on `UNKNOWN`/`DENY`. |
| `recommendGpuDutyGapMs` | Enforces mandatory `minGapMs >= 5`, monotonically widens across the early soft-taper thermal and utilization bands, jumps to `backoffGapMs` on `UNKNOWN`/`DENY`. |
| `admitGpuVramBudget` | Overflow-free fixed VRAM arena + desktop/system reserve gate (accepts uniform units: bytes up to `2^31-1` or MiB for multi-GiB GPUs). |
| `admitGpuCandidateK3` | Strong Kleene fail-closed gate requiring `cpuVerified == 1`, `domainValid == 1`, and `jobFresh == 1`. |
| `auditCourteousComputeK3` | BOINC-aligned courteous desktop compute compliance check (non-worker CPU load reserve, desktop-in-use suspend, slice/gap bounds, VRAM reserve). |
| `computeEnergyIntensity10uJ` | Operational fixed-point energy intensity in 10 µJ per functional unit `R`: `(avgPowerDeciW * elapsedTenthMs) / functionalUnitsR`. Not ISO/IEC 21031 SCI. Positive power does not truncate to 0. |
| `auditOperationalEnergyBudgetK3` | K3 budget over that 10 µJ intensity plus telemetry, courteous compute, and CPU verification. A negative intensity is UNKNOWN. An over-budget intensity is DENY. |

## 5. Auditable Receipt Fields (Recommended Host Schema)

When a host worker records a governed GPU run for audit, emit:
- `standards`: `["operational-energy-intensity-10uJ", "NVIDIA-NVSentinel-DCGM-Thermal-Margin", "BOINC-Computing-Preferences"]` (do not list ISO/IEC 21031 until `I` and `M` are wired)
- `sku_slowdown_temp_c`, `min_thermal_margin_c`, `taper_start_temp_c`, `max_temp_c`, `observed_temp_c`
- `board_power_limit_w`, `max_power_w`, `observed_power_w`, `max_util_pct`, `observed_util_pct`, `throttle_flags`
- `slice_ms`, `duty_gap_ms`, `non_worker_cpu_load_pct`, `vram_budget`, `vram_reserve`
- `energy_avg_power_deci_w`, `energy_elapsed_tenth_ms`, `energy_functional_units_r`, `energy_10uJ_per_unit`, `energy_max_10uJ_per_unit`
- `verdicts`: `{ thermal_policy, telemetry, vram, courteous, candidate, operational_energy_budget }`

## 6. Long-Term Zero-Trust GPU Execution Roadmap (CPU-First Staging)

**Near-term posture (2026-12-19):** Production and pre-beta scripts run on **CPU first** while Galerina locks down `.fungi` language semantics (`Int64`/range checks, K3 ACLs, deterministic receipts, and `gpu_governance.wasm` contracts). Long term, GPU execution plugs in underneath without relaxing any zero-trust invariant.

**Core rule:** Never treat a GPU as a trusted boundary or decision-maker. The GPU is strictly an **untrusted, bounded accelerator**; the CPU-side `.fungi`/WASM runtime remains the sole authority across five layers:

1. **Pinned, Bounded Kernels Only:** Scripts must not execute arbitrary GPU code. Long term, either compile a restricted, statically bounded `.fungi` compute subset to a portable target (e.g., WGSL/WebGPU or SPIR-V) or admit only hash-pinned, statically verified kernels with hard iteration caps so a kernel cannot hang the display driver (TDR) or escape its buffer.
2. **CPU-Side K3 Admission & Hardware-Longevity Envelope:** Every GPU slice is admitted by `gpu_governance.wasm` before dispatch (fresh telemetry, `>= 15 °C` margin below SKU slowdown temp, `<= 65%` power/utilization, `<= 20 ms` slices with `>= 5 ms` widening duty-cycle gaps, and fixed OS VRAM reserve). Any stale reading or throttle flag fails closed (`UNKNOWN`/`DENY` -> pause or fall back to CPU).
3. **Isolated VRAM Arenas:** Pre-allocate fixed-size VRAM buffers per job, zero them between runs, and never expose raw host pointers so a GPU script cannot read leftover GPU memory or starve desktop apps.
4. **Independent CPU Verification:** Treat every GPU output as an untrusted candidate. Nothing is accepted, stored, or acted on until the CPU completes full-output exact verification. A diagnostic spot-check is not admission.
5. **Automatic CPU Fallback & Operational Energy Receipts:** Because the GPU is an optional accelerator, any thermal breach, driver reset, or `UNKNOWN` telemetry degrades automatically to CPU, and every run emits a verifiable receipt recording thermal margin, duty gap, operational energy per unit of work (10 µJ/R, not ISO/IEC 21031 SCI), and the CPU verification verdict.

## Canonical K3 Wire Boundary Conversion (Audit #10)

Internal `gpu_governance.fungi` flows use compact signed integers (`1 = ALLOW`, `0 = UNKNOWN`, `-1 = DENY`).
Whenever a verdict crosses a canonical Galerina/SLIDE K3 wire boundary (`0x01 / 0xFF / 0x80`, signed `i8` `+1 / -1 / -128`),
callers **must** convert explicitly via `internalVerdictToK3Wire(v)` (and `k3WireToInternalVerdict(w)` on ingress):

- `1` (`ALLOW`) <-> `+1` (`0x01`)
- `-1` (`DENY`) <-> `-1` (`0xFF`)
- `0` (`UNKNOWN`) <-> `-128` (`0x80`)
- Any unrecognized integer fails closed to `UNKNOWN` (`-128` wire / `0` internal).

## Exact energy review

The installed integer display can hide a fractional overrun. A numerator of 21 in units of 10 µJ divided by two items displays 10. The actual ratio exceeds a per-item limit of 10. Keep the pinned module and its existing display contract unchanged.

[The separate Galerina review](review/operational_energy.fungi) checks the original numerator before a positive decision. For positive energy E, item count R and limit L, `floor((E - 1) / R) >= L` means the limit was exceeded. This avoids multiplying L by R in a signed 32-bit value. Zero measured power is permitted only with valid, bound evidence. Missing measurements must never be encoded as measured zero.

The review accepts internal K3 values. The caller must validate exact integer widths before conversion, bind readings and the owner-issued budget to the same operation, and supply current telemetry, courtesy, cancellation, CPU verification and independent authority. An unbound reading cannot establish a violation on the current operation. A confirmed refusal dominates incomplete evidence. An uncertain observation remains UNKNOWN. Only a complete positive review can return +1 at the exit. All other exits return −1.

[The tests](tests/energy-review.test.mjs) use synthetic inputs, an independent full-width comparison and the compiled supervisor. No installed dispatch or release path calls this review. Physical measurement provenance, isolation, cleanup and release still require independent verification.
