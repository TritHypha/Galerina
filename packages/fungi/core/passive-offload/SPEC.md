# Galerina Passive GPU & SIMD Offload Specification

**Module:** `packages/fungi/core/passive-offload/src/passive_offload.fungi`
**Compiled Gate:** `packages/fungi/core/passive-offload/wasm/passive_offload.wasm`
**Test Suite:** `packages/fungi/core/passive-offload/tests/passive_offload.test.mjs`
**Benchmark:** `packages/fungi/core/passive-offload/BENCHMARK.md`
**Status:** Core pure-`.fungi` module (zero TypeScript edits; respects TS-freeze)

## 1. Purpose

Every pure `.fungi` compute workload should passively inherit hardware acceleration (**5x–50x / +400%–+4,900%** throughput on dense parallel and matrix workloads) without requiring application authors to write OpenCL, WGSL, CUDA, or SIMD intrinsics, while enforcing Galerina's zero-trust hardware-longevity and independent-verification invariants.

## 2. Four-Tier Passive Compute Routing

`selectComputeTier` deterministically routes each pure compute dispatch across four tiers:

| Tier | Return Code | Target | When Selected |
|---|---:|---|---|
| **Tier 0** | `0` | Scalar CPU / WASM | Small workloads where PCIe/dispatch overhead outweighs compute, scalar-only ops, or fallback when SIMD/GPU are unavailable or capped |
| **Tier 1** | `1` | CPU SIMD (`v128` / AVX2) | Medium parallel/matrix workloads, or graceful thermal/power fallback from GPU when CPU is cool (`< 75 °C`) and SIMD is available |
| **Tier 2** | `2` | Portable GPU Shaders (WGSL / OpenCL / SPIR-V) | Large data-parallel or matrix workloads when GPU is healthy, within thermal/power caps, and `estCpuUs > estGpuTotalUs * 2` |
| **Tier 3** | `3` | GPU Tensor Cores (FP16 / INT8 matrix ops) | Large dense matrix/ML workloads (`opKind == 2`, `workUnitsK >= 50,000`) when Tensor Cores are available and GPU is within thermal/power caps |
| **DENY / FAULT** | `-1` | Fail-closed halt | Invalid/out-of-range telemetry or CPU itself at/above `75 °C` safety limit |

## 3. Mandatory Zero-Trust & Hardware-Longevity Invariants

1. **Thermal Longevity Margin (`>= 15 °C`):** GPU offload is permitted only when `gpuTempC <= gpuSlowdownTempC - 15` AND `gpuTempC <= 75 °C`. If exceeded, `selectComputeTier` passively falls back to CPU (Tier 1 or Tier 0) as long as `cpuTempC < 75 °C`.
2. **Conservative Power Cap (`<= 65%` board TDP):** GPU offload requires `gpuPowerW * 100 <= gpuBoardLimitW * 65` (e.g., `<= 123 W` on a `190 W` RTX 2060).
3. **Telemetry Freshness:** GPU telemetry older than `2,000 ms` fails closed to CPU fallback.
4. **Kernel Integrity (SHA-256):** `verifyOffloadResult` refuses (`-1`) any GPU output whose compiled/source kernel SHA-256 was not verified prior to dispatch.
5. **Independent CPU Spot-Check Verification:** Every GPU worker is treated as untrusted. `verifyOffloadResult` requires at least `8` independent CPU spot checks (`< 8` returns `0` UNKNOWN) and refuses (`-1`) if `maxAbsErrorMicros > maxAllowedErrorMicros`.
6. **ISO/IEC 21031:2024 SCI Efficiency Tracking:** `computeSciScore` computes deterministic fixed-point energy per unit work (`mJ / R`), and `computeEfficiencyGainPct` measures percentage energy-per-unit-work reduction vs CPU baseline.

## 4. Roadmap Integration

- **Phase 23 (WGSL / WebGPU):** Compiler backend emits portable WGSL kernels from pure effect-checked `.fungi` loops/tensors and dispatches via `passive_offload.wasm` (Tier 2).
- **Phase 28 (WASM `v128` SIMD):** Compiler backend auto-vectorizes pure `.fungi` loops into WASM `v128` instructions for passive Tier 1 CPU acceleration and thermal fallback.
- **Split Untrusted-GPU + Independent-CPU-Verifier:** The host runtime isolates GPU execution in a dedicated worker process and validates every result through `verifyOffloadResult` on the CPU before admission.
