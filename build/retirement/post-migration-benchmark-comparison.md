# Post-Migration Benchmark Comparison (clean idle-CPU rerun)

- **Standard & Runner**: @galerina/devtools-benchmarks (`node --expose-gc src/runner.mjs`, interpreted via `src/report-model.mjs` and `src/throughput-units.mjs`, all unit-alignment checks PASS)
- **Previous Baseline**: `packages-ts/galerina-devtools-benchmarks/results/latest.json` (commit `675e10483`, recorded in `0fe229015`, measured `2026-09-13T17:52:25.073Z`, Node v24.18.0, Rust rustc 1.98.1 (48a229cea 2026-09-01), Python Python 3.14.6)
- **Post-Migration Run (idle CPU)**: `build/retirement/post-migration-benchmark-raw.json` (commit `94a07a45f`, measured `2026-12-25T07:54:47.549Z`, Node v24.22.2, Rust rustc 1.98.1 (48a229cea 2026-09-01), Python Python 3.14.6)
- **Overall Comparison**: 30 shared benchmarks | 100 comparable runtime-benchmark pairs | median |Δ| **1.6%** | pairs with |Δ| > 10%: 7
- **Median Δ by Lane**: Galerina/Wasm legacy **-2.5%** | Node.js **-0.6%** | Rust **-0.7%** | Rust AVX2 **-1.2%** | Python **-1.6%**
- **Unavailable Diagnostic/Reference Lanes**: `galerinaGoverned`/`galerinaPassive` errored in `runner.mjs` with `TypeError: m.executeFlow is not a function` (pre-existing API drift); `slideReference`/`checkedReference` refused fail-closed (`SLIDE_COMMIT_MISMATCH` / `GALERINA-VERIFIED-NATIVE-OPERATION-EVIDENCE-REFUSED`).

## Per-Benchmark Comparison (Previous vs Post-Migration, idle CPU)

| Benchmark | Metric / Unit | Galerina/Wasm (Prev -> Now, Δ%) | Node.js (Prev -> Now, Δ%) | Rust AVX2 (Prev -> Now, Δ%) | Rust (Prev -> Now, Δ%) | Python (Prev -> Now, Δ%) | Admitted Winner (Prev -> Now) |
|---|---|---:|---:|---:|---:|---:|---|
| compute-mix ✅ | mix-ops/s | 78.3M -> 77.6M (-0.8%) | 136.3M -> 134.5M (-1.3%) | 130.9M -> 129.0M (-1.5%) | 133.1M -> 130.9M (-1.6%) | 1.1M -> 1.0M (-4.3%) | Node.js |
| arithmetic-threshold | per-call | 497.1M -> 500.5M (+0.7%) | 992.9M -> 971.2M (-2.2%) | 1.56B -> 1.57B (+0.2%) | 1.56B -> 1.56B (-0.5%) | 5.3M -> 5.3M (-1.2%) | no admitted winner |
| six-digit-guess | per-call | 36.8M -> 36.6M (-0.6%) | 2.9M -> 2.9M (-1.3%) | 74.8M -> 75.3M (+0.6%) | 77.3M -> 78.0M (+0.9%) | 116.2K -> 113.0K (-2.8%) | no admitted winner |
| record-allocation ✅ | records/s | 559.8M -> 545.7M (-2.5%) | 59.5M -> 57.5M (-3.3%) | 1.19B -> 1.17B (-1.4%) | 1.19B -> 1.17B (-1.1%) | 5.4M -> 5.7M (+7.2%) | Galerina/Wasm legacy lane |
| fibonacci-recursive | per-call | 17.3K -> 16.5K (-4.6%) | 126 -> 127 (+0.3%) | 507 -> 498 (-1.9%) | 497 -> 489 (-1.8%) | 9 -> 8 (-7.2%) | no admitted winner |
| tower-of-hanoi ✅ | moves/s | 122.5M -> 112.2M (-8.4%) | 129.0M -> 128.2M (-0.6%) | 256.0M -> 252.4M (-1.4%) | 255.5M -> 253.3M (-0.8%) | 4.4M -> 5.0M (+13.6%) | Rust AVX2 -> Rust |
| collection-pipeline ✅ | elements/s | 425.2M -> 422.4M (-0.6%) | 71.7M -> 70.2M (-2.1%) | 13.26B -> 13.27B (+0.1%) | 4.32B -> 4.33B (+0.3%) | 22.0M -> 21.1M (-4.2%) | Galerina/Wasm legacy lane |
| governance-cost | gov-factor | 3.2M -> 3.0M (-4.2%) | 2.1M -> 2.1M (+0.2%) | 907.3M -> 896.7M (-1.2%) | 893.8M -> 891.2M (-0.3%) | 42.3K -> 41.9K (-1.0%) | no cross-runtime winner |
| hardware-targets | per-call | 49.5M -> 48.3M (-2.3%) | 921.4K -> 900.6K (-2.3%) | 1.2M -> 1.2M (-1.4%) | 1.2M -> 1.2M (-0.7%) | — | no admitted winner |
| low-memory ✅ | items/s | 474.4M -> 457.2M (-3.6%) | 716.0M -> 714.8M (-0.2%) | 6.24B -> 5.86B (-6.0%) | 1.36B -> 1.36B (-0.0%) | 5.8M -> 5.8M (-0.1%) | Rust AVX2 + Rust + Node.js + Galerina/Wasm legacy lane (tie) |
| gpu-compute ✅ | kernel-evals/s | 475.1M -> 471.1M (-0.9%) | 999.8M -> 990.4M (-0.9%) | 1.19B -> 1.19B (-0.4%) | 1.19B -> 1.18B (-0.8%) | 12.7M -> 12.5M (-1.7%) | Rust -> Rust AVX2 |
| matrix-multiply ✅ | mul-adds/s | 446.1M -> 440.7M (-1.2%) | 623.2M -> 610.2M (-2.1%) | 1.44B -> 1.40B (-3.3%) | 1.51B -> 1.51B (-0.2%) | 18.56B -> 20.59B (+10.9%) | Python |
| crypto-ops | per-call | — | — | — | — | — | no admitted winner |
| text-html | per-call | — | — | — | — | — | no admitted winner |
| tri-logic ✅ | trit-ops/s | 474.1M -> 465.6M (-1.8%) | 958.9M -> 1.00B (+4.5%) | 1.41B -> 1.39B (-1.2%) | 1.41B -> 1.38B (-1.8%) | 14.5M -> 13.2M (-9.1%) | Rust AVX2 |
| verified-native-operation ✅ | element-reads/s | — | 2.03B -> 1.99B (-2.2%) | 3.71B -> 3.69B (-0.6%) | 2.40B -> 2.35B (-1.8%) | 20.2M -> 19.8M (-1.7%) | Rust AVX2 |
| data-query ✅ | record-scans/s | — | 387.2M -> 388.2M (+0.3%) | — | — | 7.0M -> 7.0M (+0.1%) | Node.js |
| call-chain ✅ | chains/s | 54.8M -> 52.5M (-4.2%) | 42.4M -> 46.5M (+9.8%) | 153.2M -> 150.1M (-2.0%) | 154.1M -> 153.2M (-0.6%) | 2.3M -> 2.4M (+5.0%) | Rust |
| nbody ✅ | force-evals/s | 29.4M -> 27.0M (-8.2%) | 122.9M -> 122.2M (-0.6%) | — | — | 1.9M -> 1.4M (-23.7%) | Node.js |
| json-parse ✅ | records/s | — | 1.1M -> 3.4M (+208.6%) | — | — | 760.5K -> 682.0K (-10.3%) | Node.js |
| mandelbrot ✅ | pixels/s | 9.1M -> 7.8M (-14.3%) | 6.3M -> 6.3M (-0.3%) | 23.8M -> 23.5M (-1.5%) | 23.8M -> 23.4M (-1.6%) | 270.3K -> 265.8K (-1.6%) | Rust AVX2 |
| spectral-norm ✅ | A-evals/s | — | 240.5M -> 240.3M (-0.1%) | 372.7M -> 370.8M (-0.5%) | 377.4M -> 367.4M (-2.7%) | 3.4M -> 3.3M (-2.2%) | Rust -> Rust AVX2 |
| binary-trees ✅ | nodes/s | 584.7M -> 529.0M (-9.5%) | 73.8M -> 78.6M (+6.6%) | 20.0M -> 20.2M (+0.6%) | 20.3M -> 20.3M (+0.1%) | 5.2M -> 5.3M (+2.7%) | Python |
| spore-container ✅ | containers/s | — | 49.5K -> 48.2K (-2.6%) | 171.2K -> 185.5K (+8.4%) | 172.5K -> 182.7K (+5.9%) | 87.9K -> 87.3K (-0.7%) | Rust -> Rust AVX2 |
| framework-pipeline ✅ | requests/s | — | 145.5K -> 79.4K (-45.4%) | — | — | 168.5K -> 164.5K (-2.4%) | Python |
| http-throughput | per-call | — | — | — | — | — | no admitted winner |
| naming-check | per-call | — | — | — | — | — | no admitted winner |
| context-receipt | per-call | — | — | — | — | — | no admitted winner |
| intelligence-search | per-call | — | — | — | — | — | no admitted winner |
| provenance-trace | per-call | — | — | — | — | — | no admitted winner |
