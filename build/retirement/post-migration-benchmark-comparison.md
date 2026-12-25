# Post-Migration Benchmark Comparison (Closing Stages 3-5)

- **Standard & Runner**: @galerina/devtools-benchmarks (`node --expose-gc src/runner.mjs`, interpreted via `src/report-model.mjs` and `src/throughput-units.mjs`, all unit-alignment checks PASS)
- **Previous Baseline**: `packages-ts/galerina-devtools-benchmarks/results/latest.json` (commit `675e10483`, recorded in `0fe229015`, measured `2026-09-13T17:52:25.073Z`, Node v24.18.0, Rust rustc 1.98.1 (48a229cea 2026-09-01), Python Python 3.14.6)
- **Post-Migration Run**: `build/retirement/post-migration-benchmark-raw.json` (commit `5afe7cb23`, measured `2026-12-25T04:11:00.840Z`, Node v24.22.2, Rust rustc 1.98.1 (48a229cea 2026-09-01), Python Python 3.14.6)
- **Overall Comparison**: 100 comparable runtime-benchmark pairs | median |Δ| **1.7%** | pairs with |Δ| > 10%: 5
- **Median Δ by Lane**: Galerina/Wasm legacy **-2.6%** | Node.js **+0.5%** | Rust **+1.1%** | Rust AVX2 **-0.4%** | Python **+1.1%**
- **Unavailable Diagnostic/Reference Lanes**: `galerinaGoverned`/`galerinaPassive` errored in `runner.mjs` with `TypeError: m.executeFlow is not a function` (pre-existing API drift); `slideReference`/`checkedReference` refused fail-closed (`SLIDE_COMMIT_MISMATCH` / `GALERINA-VERIFIED-NATIVE-OPERATION-EVIDENCE-REFUSED`).

## Per-Benchmark Comparison (Previous vs Post-Migration)

| Benchmark | Metric / Unit | Galerina/Wasm (Prev -> Now, Δ%) | Node.js (Prev -> Now, Δ%) | Rust AVX2 (Prev -> Now, Δ%) | Rust (Prev -> Now, Δ%) | Python (Prev -> Now, Δ%) | Admitted Winner (Prev -> Now) |
|---|---|---:|---:|---:|---:|---:|---|
| compute-mix ✅ | mix-ops/s | 78.3M -> 79.9M (+2.0%) | 136.3M -> 137.3M (+0.7%) | 130.9M -> 132.5M (+1.2%) | 133.1M -> 134.5M (+1.1%) | 1.1M -> 1.0M (-5.7%) | Node.js |
| arithmetic-threshold | per-call | 497.1M -> 504.0M (+1.4%) | 992.9M -> 970.5M (-2.2%) | 1.56B -> 1.57B (+0.6%) | 1.56B -> 1.60B (+2.1%) | 5.3M -> 5.6M (+4.0%) | no admitted winner |
| six-digit-guess | per-call | 36.8M -> 37.9M (+2.9%) | 2.9M -> 3.0M (+2.3%) | 74.8M -> 71.7M (-4.2%) | 77.3M -> 79.3M (+2.6%) | 116.2K -> 119.9K (+3.2%) | no admitted winner |
| record-allocation ✅ | records/s | 559.8M -> 559.8M (-0.0%) | 59.5M -> 59.3M (-0.3%) | 1.19B -> 1.17B (-1.2%) | 1.19B -> 1.17B (-1.3%) | 5.4M -> 5.6M (+5.1%) | Galerina/Wasm legacy lane |
| fibonacci-recursive | per-call | 17.3K -> 16.4K (-5.1%) | 126 -> 132 (+4.6%) | 507 -> 517 (+1.9%) | 497 -> 505 (+1.6%) | 8.67 -> 8.30 (-4.3%) | no admitted winner |
| tower-of-hanoi ✅ | moves/s | 122.5M -> 114.5M (-6.6%) | 129.0M -> 130.1M (+0.8%) | 256.0M -> 247.0M (-3.5%) | 255.5M -> 262.2M (+2.6%) | 4.4M -> 5.1M (+16.3%) | Rust AVX2 -> Rust |
| collection-pipeline ✅ | elements/s | 425.2M -> 432.1M (+1.6%) | 71.7M -> 73.3M (+2.3%) | 13.26B -> 13.88B (+4.6%) | 4.32B -> 4.43B (+2.6%) | 22.0M -> 21.8M (-1.1%) | Galerina/Wasm legacy lane |
| governance-cost | gov-factor | 3.2M -> 3.1M (-2.6%) | 2.1M -> 2.1M (-0.5%) | 907.3M -> 895.0M (-1.4%) | 893.8M -> 900.6M (+0.8%) | 42.3K -> 41.8K (-1.2%) | no cross-runtime winner |
| hardware-targets | per-call | 49.5M -> 46.8M (-5.4%) | 921.4K -> 912.4K (-1.0%) | 1.2M -> 1.2M (-0.8%) | 1.2M -> 1.2M (-0.9%) | — | no admitted winner |
| low-memory ✅ | items/s | 474.4M -> 453.6M (-4.4%) | 716.0M -> 724.6M (+1.2%) | 6.24B -> 6.14B (-1.6%) | 1.36B -> 1.37B (+0.6%) | 5.8M -> 5.9M (+2.3%) | Rust AVX2 + Rust + Node.js + Galerina/Wasm legacy lane (tie) |
| gpu-compute ✅ | kernel-evals/s | 475.1M -> 480.7M (+1.2%) | 999.8M -> 1.00B (+0.4%) | 1.19B -> 1.20B (+0.8%) | 1.19B -> 1.21B (+1.8%) | 12.7M -> 12.8M (+0.5%) | Rust |
| matrix-multiply ✅ | mul-adds/s | 446.1M -> 448.5M (+0.5%) | 623.2M -> 628.7M (+0.9%) | 1.44B -> 1.43B (-1.0%) | 1.51B -> 1.53B (+1.1%) | 18.56B -> 19.85B (+7.0%) | Python |
| crypto-ops | per-call | — | — | — | — | — | no admitted winner |
| text-html | per-call | — | — | — | — | — | no admitted winner |
| tri-logic ✅ | trit-ops/s | 474.1M -> 478.4M (+0.9%) | 958.9M -> 999.1M (+4.2%) | 1.41B -> 1.40B (-0.2%) | 1.41B -> 1.41B (+0.2%) | 14.5M -> 14.7M (+1.1%) | Rust AVX2 -> Rust |
| verified-native-operation ✅ | element-reads/s | — | 2.03B -> 1.99B (-2.2%) | 3.71B -> 3.61B (-2.6%) | 2.40B -> 2.40B (+0.2%) | 20.2M -> 20.1M (-0.5%) | Rust AVX2 |
| data-query ✅ | record-scans/s | — | 387.2M -> 387.2M (-0.0%) | — | — | 7.0M -> 7.2M (+2.3%) | Node.js |
| call-chain ✅ | chains/s | 54.8M -> 53.0M (-3.4%) | 42.4M -> 43.4M (+2.4%) | 153.2M -> 154.5M (+0.8%) | 154.1M -> 154.2M (+0.1%) | 2.3M -> 2.5M (+8.9%) | Rust -> Rust AVX2 |
| nbody ✅ | force-evals/s | 29.4M -> 27.7M (-5.7%) | 122.9M -> 123.5M (+0.5%) | — | — | 1.9M -> 1.8M (-4.6%) | Node.js |
| json-parse ✅ | records/s | — | 1.1M -> 3.3M (+198.4%) | — | — | 760.5K -> 773.5K (+1.7%) | Node.js |
| mandelbrot ✅ | pixels/s | 9.1M -> 7.9M (-13.3%) | 6.3M -> 6.2M (-1.5%) | 23.8M -> 23.8M (-0.3%) | 23.8M -> 23.7M (-0.0%) | 270.3K -> 245.9K (-9.0%) | Rust AVX2 |
| spectral-norm ✅ | A-evals/s | — | 240.5M -> 240.4M (-0.1%) | 372.7M -> 377.7M (+1.3%) | 377.4M -> 378.8M (+0.4%) | 3.4M -> 3.1M (-8.2%) | Rust |
| binary-trees ✅ | nodes/s | 584.7M -> 542.9M (-7.1%) | 73.8M -> 74.8M (+1.4%) | 20.0M -> 19.4M (-3.1%) | 20.3M -> 20.9M (+2.9%) | 5.2M -> 5.1M (-1.7%) | Python |
| spore-container ✅ | containers/s | — | 49.5K -> 49.4K (-0.2%) | 171.2K -> 170.5K (-0.4%) | 172.5K -> 196.7K (+14.0%) | 87.9K -> 84.2K (-4.2%) | Rust |
| framework-pipeline ✅ | requests/s | — | 145.5K -> 80.2K (-44.9%) | — | — | 168.5K -> 172.5K (+2.4%) | Python |
| http-throughput | per-call | — | — | — | — | — | no admitted winner |
| naming-check | per-call | — | — | — | — | — | no admitted winner |
| context-receipt | per-call | — | — | — | — | — | no admitted winner |
| intelligence-search | per-call | — | — | — | — | — | no admitted winner |
| provenance-trace | per-call | — | — | — | — | — | no admitted winner |
