# Benchmark report — interpreted views

Current run: `results/latest.json`. Baseline (last distinct run): 2026-09-13\_pre-migration-baseline.

## How to read this report

- **Higher is better** for admitted throughput rates such as operations, records or requests per second.
- **Lower is better** for memory allocation measured as heap bytes per operation. Throughput shown on those rows is secondary and does not choose the winner.
- **✅ means the workload is work-equivalent and unit-aligned for cross-runtime ranking; it does not mean Galerina won.**
- A row without ✅ may show observations, but it receives no admitted winner or product place.
- The production Galerina place remains unmeasured until an admitted `slide` lane exists. The legacy Wasm lane remains ranked historical evidence; neither it nor the diagnostic interpreter may claim that product place.

- **Checked reference - no permission** and **SLIDE reference - permission present** are non-authorizing laboratory observations. They are visible for the one-million-loop comparison but cannot win or count as Galerina production.

## 1. Difference from the last run

100 runtime·benchmark pairs · median |Δ| 1.6% · >10%: 7. Higher throughput is better; a positive Δ means a higher measured rate, not automatically a causal improvement.

| Benchmark | Runtime | Last | Now | Δ% |
|---|---|--:|--:|--:|
| json-parse | Node.js | 1.1M | 3.4M | +208.6% |
| framework-pipeline | Node.js | 145.5K | 79.4K | -45.4% |
| nbody | Python | 1.9M | 1.4M | -23.7% |
| mandelbrot | Galerina/Wasm legacy lane | 9.1M | 7.8M | -14.3% |
| tower-of-hanoi | Python | 4.4M | 5.0M | +13.6% |
| matrix-multiply | Python | 18.56B | 20.59B | +10.9% |
| json-parse | Python | 760.5K | 682.0K | -10.3% |
| call-chain | Node.js | 42.4M | 46.5M | +9.8% |
| binary-trees | Galerina/Wasm legacy lane | 584.7M | 529.0M | -9.5% |
| tri-logic | Python | 14.5M | 13.2M | -9.1% |
| tower-of-hanoi | Galerina/Wasm legacy lane | 122.5M | 112.2M | -8.4% |
| spore-container | Rust AVX2 | 171.2K | 185.5K | +8.4% |
| nbody | Galerina/Wasm legacy lane | 29.4M | 27.0M | -8.2% |
| record-allocation | Python | 5.4M | 5.7M | +7.2% |
| fibonacci-recursive | Python | 9 | 8 | -7.2% |
| binary-trees | Node.js | 73.8M | 78.6M | +6.6% |
| low-memory | Rust AVX2 | 6.24B | 5.86B | -6.0% |
| spore-container | Rust | 172.5K | 182.7K | +5.9% |
| call-chain | Python | 2.3M | 2.4M | +5.0% |
| fibonacci-recursive | Galerina/Wasm legacy lane | 17.3K | 16.5K | -4.6% |

## 2. Cross-language (current run)

| Benchmark | Unit | Better | Winner | Galerina/SLIDE production place | Comment | Rust AVX2 | Rust | C++ | Node.js | Galerina/Wasm legacy lane | Checked reference - no permission | SLIDE reference - permission present | Galerina governed diagnostic | Python |
|---|---|---|---|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| compute-mix ✅ | mix-ops/s | higher is better | Node.js | not measured | Winner uses the highest admitted same-unit throughput. | 129.0M | 130.9M | — | 134.5M | 77.6M | — | — | — | 1.0M |
| arithmetic-threshold | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | 1.57B | 1.56B | — | 971.2M | 500.5M | — | — | — | 5.3M |
| six-digit-guess | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | 75.3M | 78.0M | — | 2.9M | 36.6M | — | — | — | 113.0K |
| record-allocation ✅ | heap bytes/op | lower is better (heap bytes/op) | Galerina/Wasm legacy lane | not measured | Winner uses the lowest non-negative heap bytes/op; throughput is secondary. | — | — | — | 1.71 | <0.001 | — | — | — | 0.010 |
| fibonacci-recursive | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | 498 | 489 | — | 127 | 16.5K | — | — | — | 8 |
| tower-of-hanoi ✅ | moves/s | higher is better | Rust | not measured | Winner uses the highest admitted same-unit throughput. | 252.4M | 253.3M | — | 128.2M | 112.2M | — | — | — | 5.0M |
| collection-pipeline ✅ | heap bytes/op | lower is better (heap bytes/op) | Galerina/Wasm legacy lane | not measured | Winner uses the lowest non-negative heap bytes/op; throughput is secondary. | — | — | — | 0.163 | <0.001 | — | — | — | 0.040 |
| governance-cost | gov-factor | internal only | no cross-runtime winner | not ranked | Governance compares Galerina tiers only; native lanes perform different work. | 896.7M | 891.2M | — | 2.1M | 3.0M | — | — | — | 41.9K |
| hardware-targets | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | 1.2M | 1.2M | — | 900.6K | 48.3M | — | — | — | — |
| low-memory ✅ | heap bytes/op | lower is better (heap bytes/op) | Rust AVX2 + Rust + Node.js + Galerina/Wasm legacy lane (tie) | not measured | Winner uses the lowest non-negative heap bytes/op; throughput is secondary. | 0.00 | 0.00 | — | 0.00 | 0.00 | — | — | — | 0.270 |
| gpu-compute ✅ | kernel-evals/s | higher is better | Rust AVX2 | not measured | Winner uses the highest admitted same-unit throughput. | 1.19B | 1.18B | — | 990.4M | 471.1M | — | — | — | 12.5M |
| matrix-multiply ✅ | mul-adds/s | higher is better | Python | not measured | Winner uses the highest admitted same-unit throughput. | 1.40B | 1.51B | — | 610.2M | 440.7M | — | — | — | 20.59B |
| crypto-ops | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| text-html | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| tri-logic ✅ | trit-ops/s | higher is better | Rust AVX2 | not measured | Winner uses the highest admitted same-unit throughput. | 1.39B | 1.38B | — | 1.00B | 465.6M | — | — | — | 13.2M |
| verified-native-operation ✅ | element-reads/s | higher is better | Rust AVX2 | not applicable - references are unranked | Native controls may be ranked; the checked and SLIDE reference lanes remain visible but unranked. | 3.69B | 2.35B | — | 1.99B | — | — | — | — | 19.8M |
| data-query ✅ | record-scans/s | higher is better | Node.js | not measured | Winner uses the highest admitted same-unit throughput. | — | — | — | 388.2M | — | — | — | — | 7.0M |
| call-chain ✅ | chains/s | higher is better | Rust | not measured | Winner uses the highest admitted same-unit throughput. | 150.1M | 153.2M | — | 46.5M | 52.5M | — | — | — | 2.4M |
| nbody ✅ | force-evals/s | higher is better | Node.js | not measured | Winner uses the highest admitted same-unit throughput. | — | — | — | 122.2M | 27.0M | — | — | — | 1.4M |
| json-parse ✅ | records/s | higher is better | Node.js | not measured | Winner uses the highest admitted same-unit throughput. | — | — | — | 3.4M | — | — | — | — | 682.0K |
| mandelbrot ✅ | pixels/s | higher is better | Rust AVX2 | not measured | Winner uses the highest admitted same-unit throughput. | 23.5M | 23.4M | — | 6.3M | 7.8M | — | — | — | 265.8K |
| spectral-norm ✅ | A-evals/s | higher is better | Rust AVX2 | not applicable - native controls only | This workload deliberately excludes a Galerina subject; it ranks only equivalent native controls. | 370.8M | 367.4M | — | 240.3M | — | — | — | — | 3.3M |
| binary-trees ✅ | heap bytes/op | lower is better (heap bytes/op) | Python | not measured | Winner uses the lowest non-negative heap bytes/op; throughput is secondary. | — | — | — | 3.16 | <0.001 | — | — | — | 0.00 |
| spore-container ✅ | containers/s | higher is better | Rust AVX2 | not measured | Winner uses the highest admitted same-unit throughput. | 185.5K | 182.7K | — | 48.2K | — | — | — | — | 87.3K |
| framework-pipeline ✅ | requests/s | higher is better | Python | not measured | Winner uses the highest admitted same-unit throughput. | — | — | — | 79.4K | — | — | — | — | 164.5K |
| http-throughput | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| naming-check | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| context-receipt | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| intelligence-search | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |
| provenance-trace | per-call | not certified | no admitted winner | not ranked | Measurements are visible, but this workload is not work-equivalence certified. | — | — | — | — | — | — | — | — | — |

## 3. Galerina/SLIDE versus archived Galerina/Wasm

Status: `DEFERRED\_NO\_SLIDE\_LANE`. Frozen baseline: `2026-08-02\_galerina-wasm-before-slide`.

No production `slide` lane is present. The next executable-backend run will compare its Galerina/SLIDE measurements with the frozen Galerina/Wasm archive; no old Wasm rerun will replace that evidence.

This transition evidence compares performance only. It does not release production authority.
