# Passive Offload Live Hardware Benchmark (RTX 2060 vs i9-9900K)

**Measured:** 2026-12-21T00:12:00Z (UTC)  
**Status:** Historical measurement record. The numbers below are not an authoritative admission of the GPU result, and they are not a standing SKU constant. The `90 °C` figure was whatever `nvidia-smi` returned on that run; current runs must query slowdown again and must refuse when the query is missing. New runs write `bench/runs/<timestamp>-<runid>/manifest.json` and do not overwrite this record.  
**Host:** Intel Core i9-9900K (AVX2, live HWiNFO telemetry) + NVIDIA GeForce RTX 2060 (Turing `sm_75`, 190 W board limit). That run observed slowdown `90 °C`.  
**Governance Module at measurement time:** `wasm/passive_offload.wasm` (`1,682 B`, SHA-256 `803eee25589d7aa78f472a8da0e4c308e307422d9af3ac051268130a78742454`). The current artifact hash is `wasm/build-manifest.json`.  
**OpenCL Kernel:** `bench/gemm_tiled.cl` (`1,024 B`, SHA-256 `927b0caa3626eba4c48c771f8a9bfa2c2504d4bf16de325a81508c43da13c148`)  
**Historical raw file (not overwritten):** `bench/benchmark-results.json`

---

## 1. Benchmark Results (Dense FP32 Matrix Multiplication)

All routing and post-run admission decisions were made live by `passive_offload.wasm` using real `nvidia-smi` and HWiNFO CSV telemetry (zero hardcoded temperatures, powers, or telemetry ages). `hasTensorCore = 0` was passed honestly because the OpenCL FP32 kernel executes on Tier 2 GPU shaders, not Tensor Cores.

| Matrix | Selected Tier | JS Scalar CPU | NumPy 2.5.2 AVX2/BLAS CPU | GPU Kernel (RTX 2060) | GPU E2E (incl. PCIe) | GPU Cold Setup | CPU Verify (64 random) | Speedup vs JS (E2E) | Speedup vs NumPy AVX2 (Kernel / E2E / E2E+Verify) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `32 × 32` | **Tier 0** (Scalar CPU) | `0.3018 ms` (`0.22 GFLOPS`) | `0.0037 ms` (`17.50 GFLOPS`) | Skipped | Skipped | — | — | — | — |
| `512 × 512` | **Tier 1** (CPU SIMD) | `227.09 ms` (`1.18 GFLOPS`) | `0.7900 ms` (`339.81 GFLOPS`) | Skipped | Skipped | — | — | — | Kept on CPU SIMD (GPU + PCIe does not beat AVX2 by `> 2×`) |
| `1024 × 1024` | **Tier 2** (GPU Shader) | `1,830.89 ms` (`1.17 GFLOPS`) | `3.8628 ms` (`555.95 GFLOPS`) | `3.8059 ms` (`564.25 GFLOPS`) | `5.8234 ms` (`368.77 GFLOPS`, PCIe `2.0175 ms`) | `689.09 ms` | `11.3804 ms` | **`314.40×`** | `1.01×` / `0.66×` / `0.22×` |

### Key Engineering Takeaways
1. **Passive tier routing works against a real native baseline:** At `32 × 32`, `passive_offload.wasm` kept work on Tier 0 Scalar CPU. At `512 × 512`, against real NumPy AVX2/BLAS (`0.79 ms`), `passive_offload.wasm` automatically selected **Tier 1 CPU SIMD** instead of paying PCIe overhead.
2. **Naive tiled OpenCL FP32 vs tuned AVX2 BLAS:** At `1024 × 1024`, the simple 16×16 tiled OpenCL FP32 kernel matches tuned AVX2 BLAS on kernel time (`1.01×`) but trails end-to-end (`0.66×`) once `2.02 ms` of PCIe transfer is included, and `689.09 ms` of cold OpenCL compile/allocation must be amortized across persistent workloads. This confirms why **Phase 28 CPU WASM `v128` SIMD is prioritized ahead of Phase 23 GPU offload**.

---

## 2. Live Hardware Telemetry & Operational Energy Intensity

| Metric | `32 × 32` | `512 × 512` | `1024 × 1024` (Pre → Post) | Limit / Policy |
|---|---|---|---|---|
| **GPU Temp (`nvidia-smi`)** | `46 °C` | `46 °C` | `45 °C → 47 °C` | Current rule: `< min(75 °C, slowdown − 15 °C)`. This run observed slowdown `90 °C`, so the binding cap was `< 75 °C`. Equality with the ceiling is refused. |
| **GPU Power (`nvidia-smi`)** | `34.89 W` | `34.80 W` | `34.81 W → 52.55 W` (`27.7%` TDP) | `<= 65%` of `190 W` (`123.5 W`) |
| **GPU Utilization / Fault Throttle** | `7%` / `0x0` | `8%` / `0x0` | `7% → 12%` / `0x0` | `<= 65%` util, `0` fault throttle flags |
| **CPU Temp (HWiNFO Live CSV)** | `50 °C` (`age 1867 ms`) | `51 °C` (`age 637 ms`) | `61 °C → 50 °C` (`age 1439 → 757 ms`) | `< 75 °C`, freshness `<= 2000 ms` |
| **CPU Package Power (HWiNFO)** | `16.31 W` | `25.38–34.46 W` | `38.19 W` (JS) / `41.91–45.85 W` (NumPy) | Live measured |
| **Mandatory Duty Gap** | `5 ms` | `5 ms` | `5 ms` between timed GPU launches | Enforced in loop |

### Operational Energy-per-Work Intensity (`1024 × 1024`)
Computed by `computeEnergyIntensity10uJ` (reported in `uJ / MFLOP`; positive power never truncates to `0`):
- **JS Scalar CPU:** `32,570 uJ / MFLOP`
- **NumPy AVX2/BLAS CPU:** `70 uJ / MFLOP`
- **RTX 2060 OpenCL E2E:** `140 uJ / MFLOP` (`**99%**` reduction vs JS scalar; `-100%` vs NumPy AVX2 BLAS)

> **Metric disclaimer:** This is an **operational energy-per-work intensity metric**, NOT full **ISO/IEC 21031 SCI** (`((E * I) + M) / R`), which additionally requires grid carbon intensity (`I`) and embodied hardware emissions (`M`).

---

## 3. Zero-Trust Verification & Explicit Scope Caveats

- **Historical sample, not an authoritative ALLOW:** `opencl_gemm.py` wrote the complete `4,194,304 B` raw FP32 output buffer (`outputSha256 = bfebe5c491b8692d2149ce6a2140df8582110f29af4af08a116d666ff9f83a08`) without selecting verification coordinates. The host then drew `64` coordinates. Under the withdrawn rule, a sample of `>= 8` checks could return `verifyOffloadResult = 1`. That return is **not** authoritative admission. `64 / 1,048,576` compared elements is a diagnostic spot-check. Current `verifyOffloadResult` returns ALLOW only for full-output exact verification (`authorityMode == 1`, `exactMode == 1`, `comparedCount == totalCount`).
- **Diagnostic-only scope:** A partial sample does not prove the unchecked elements. Authoritative admission requires full-output exact verification or a deterministic proof/re-check of the whole output. A clean diagnostic sample stays UNKNOWN.
- **Scope limits:** These results measure dense FP32 GEMM only; they do **not** claim universal application-level acceleration or Tensor Core execution.
