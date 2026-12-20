# Galerina Passive Offload — Live RTX 2060 Benchmark

**Date:** 2026-12-20 (UTC)
**Host GPU:** NVIDIA GeForce RTX 2060 (Turing `sm_75`, 190 W board power limit, 90 °C slowdown reference)
**Gate Artifact:** `packages/fungi/core/passive-offload/wasm/passive_offload.wasm`
**Raw Results:** `packages/fungi/core/passive-offload/bench/benchmark-results.json`

## 1. Verified Artifact Hashes (Zero-Trust Pinning)

| Artifact | Size | SHA-256 |
|---|---:|---|
| `src/passive_offload.fungi` | 7,535 B | `27097dd0b0c35ce15e0027ecb8cf4591211f69c6eadcd8e9aef3391bb1ab9822` |
| `wasm/passive_offload.wat` | 12,898 B | `7aa8a3b3ca18a1569dd4a5ab093cdd3bd7ba5c36c3741a12ce4844540c520a1d` |
| `wasm/passive_offload.wasm` | 1,294 B | `aa2e3cb29b5cb4c4bbad3f012f348890147cc3d1b45aba770267c8448872606f` |
| `bench/gemm_tiled.cl` | 891 B | `927b0caa3626eba4c48c771f8a9bfa2c2504d4bf16de325a81508c43da13c148` |

## 2. Live RTX 2060 vs CPU Scalar FP32 GEMM Results

Workload: Dense `N × N` FP32 matrix multiplication (`C = A × B`, `2N³` FLOPs).
- **CPU Baseline:** Cache-friendly scalar `i-k-j` `Float32Array` GEMM in Node.js v24.22.2 (35 W conservative single-core package delta estimate for SCI comparison).
- **GPU Offload:** `16 × 16` local-memory tiled OpenCL FP32 kernel (`bench/gemm_tiled.cl`) dispatched only when `passive_offload.wasm` (`selectComputeTier`) admits GPU execution.

| Matrix Size | FLOPs | Passive Gate Tier (Shader / Tensor-capable) | CPU Scalar Time | GPU E2E Time (incl. PCIe) | GPU Kernel Time (VRAM) | Speedup E2E (`×` / `%`) | Speedup Kernel (`×` / `%`) | CPU GFLOPS | GPU E2E GFLOPS | GPU Kernel GFLOPS | CPU GFLOPS/W | GPU E2E GFLOPS/W | Independent CPU Verify (64 spots) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **32 × 32** | 65,536 | **Tier 0** / **Tier 0** (CPU Scalar — PCIe > compute) | 0.095 ms | *not offloaded* | *not offloaded* | — | — | 0.690 | — | — | 0.020 | — | N/A (CPU native) |
| **512 × 512** | 268.4 M | **Tier 2** / **Tier 3** | 232.71 ms | **1.119 ms** | **0.453 ms** | **207.90× (+20,689.9%)** | **513.72× (+51,271.8%)** | 1.154 | **239.82** | **592.59** | 0.033 | **4.623** *(140×)* | **PASS (`1`)**, `max |diff| = 0` |
| **1024 × 1024** | 2.147 G | **Tier 2** / **Tier 3** | 1,796.33 ms | **6.416 ms** | **3.787 ms** | **279.96× (+27,896.2%)** | **474.36× (+47,336.2%)** | 1.195 | **334.69** | **567.09** | 0.034 | **6.318** *(185×)* | **PASS (`1`)**, `max |diff| = 0` |

*Note on `max |diff| = 0`*: Deterministic matrix entries are dyadic fractions `(k / 256) - 0.5`, which are exact in IEEE-754 FP32; all 64 independently recomputed CPU dot products matched the GPU output bit-for-bit (`maxAbsErrorMicros = 0 <= 1000`).

## 3. Hardware-Longevity Telemetry & ISO/IEC 21031 SCI Compliance

- **Pre-run GPU telemetry:** `47 °C`, `34.99 W` / `190 W`, SM clock `420 MHz`.
- **Peak GPU temperature during benchmark:** **`48 °C`** (`27 °C` below the `75 °C` hard cap; `42 °C` below the `90 °C` slowdown reference).
- **Peak GPU power during benchmark:** **`52.97 W`** (`27.9%` of `190 W` board limit — well below the `65% / 123 W` cap).
- **Zero-trust K3 verification (`verifyOffloadResult`):** Returned **`1` (ALLOW)** on both `512 × 512` and `1024 × 1024` runs (kernel SHA-256 verified before launch, 64/64 independent CPU spot checks matched, thermal & power limits held).
- **ISO/IEC 21031 SCI energy intensity:** CPU scalar consumed `29–30 mJ / MFLOP`; GPU end-to-end offload reduced energy intensity to `< 0.2 mJ / MFLOP` (**`> 99%` energy saved per MFLOP**, **`140×–185×` higher GFLOPS/W**).

## 4. Mapping to Galerina Roadmap (Phase 23 & Phase 28)

This module is pure `.fungi` and respects the current `packages-ts/` freeze. Wiring passive acceleration end-to-end for every `.fungi` app requires the following future compiler/runtime steps (each requiring an explicit TS-freeze exception when scheduled):

1. **Phase 28 — WASM `v128` SIMD Backend (`packages-ts/galerina-core-compiler`, `packages-ts/galerina-target-wasm`):**
   - Auto-vectorize pure, effect-checked `.fungi` loops into WASM `v128` instructions so Tier 1 dispatches from `passive_offload.wasm` run vectorized on CPU automatically (including during GPU thermal/power fallback).
2. **Phase 23 — Portable WGSL / WebGPU Backend (`packages-ts/galerina-target-gpu`):**
   - Replace the current plan-only GPU target stub with a GIR → WGSL kernel emitter for pure data-parallel and tensor kernels, hash-pinning each emitted kernel and gating dispatch + independent CPU verification through `passive_offload.wasm` (Tier 2).
3. **Tier 3 Tensor-Core Lowering (FP16 / INT8):**
   - Extend the GPU backend with verified FP16/INT8 matrix-multiply lowering (WebGPU subgroup matrix / PTX) for dense linear algebra and ML workloads routed to Tier 3 (`>= 50 MFLOPs`) on Tensor-Core GPUs such as the RTX 2060.
4. **Split Untrusted-GPU + Independent-CPU-Verifier Host Runtime:**
   - Isolate GPU kernel execution in a dedicated worker process communicating via loopback IPC + atomic spool, while a separate CPU verifier process runs `verifyOffloadResult` and `gpu_governance.wasm` before admitting any result.
