# Galerina tensor plugin

**Decision. Keep CPU as the default.** This package demonstrates independent checking of a small GPU job on the local RTX 2060. On both final passes, every checked matrix took longer end to end than its scalar reference. The clearest example is the 256 by 256 half-input product. The second final pass took 54.2606 ms on the CPU, 0.143 ms for GPU enqueue through completion and 2,024.8666 ms for the entire verified call.

## Run a pure plan

Start at the repository root with Node 24.22.2. The pinned modules can run without rebuilding the compiler. The GPU route also requires x64 Windows, the NVIDIA system tools, the OpenCL driver and the pre-existing device profile below. There is no installation step for a Python or ML runtime.

```powershell
$p = 'packages/fungi/core/tensor-plugin'
node "$p/index.mjs" cpu
node "$p/index.mjs" gpu
node "$p/index.mjs" auto
```

The example program in `packages/fungi/core/tensor-plugin/examples/matmul.fungi` exports pure flows `tensorPlan` and `tensorElement`. Plan slots 0 through 5 hold the operation ID, type ID, m, n, k and integer scale. The host bounds the shape before reading contiguous row-major lanes by matrix ID (0 or 1) and index. The example multiplies [[1,2],[3,4]] by [[5,6],[7,8]] to produce [19,22,43,50]. The plan requests work. Only the host can invoke this package's device path. This is a pinned example protocol, with no new language syntax, compiler intrinsic, arbitrary module loader, SLIDE registration or deployment authority.

The public module also accepts exact input records. For example, the following code in an ES module at the repository root returns one signed 32-bit sum per row.

```js
import {runTensor} from "./packages/fungi/core/tensor-plugin/index.mjs";
const {output, receipt} = await runTensor({
  op:"reduce", dtype:"i8", m:2, n:3, k:1,
  a:[1,-2,3,4,5,6], b:[], scale:1
}, {backend:"cpu"});
console.log([...output], receipt.backend); // [2, 15] cpu
```

Choose `gpu` to require actual GPU work. Use `auto` to accept the scalar answer if initial device observation is unavailable or refused. That receipt names the CPU and the fallback. After successful preflight, busy, pin, process, timing, telemetry or numerical failures reject the request. The CPU receipt records zero accelerator cells checked. Receipts are diagnostics, with no authority to dispatch another job.

## Data contract

The host accepts plain records, dense plain number arrays and the three exact backend names. It refuses accessors, proxies, extra keys, non-finite data, coercions and wrapping dimensions. It snapshots input into owned typed arrays before any asynchronous work. A missing second operand is represented by an empty array. The scale is 1 except for scaling. The plan protocol has integer lanes. Use the host API for fractional half inputs.

| ID | Operation | A | B | Output |
| --- | --- | --- | --- | --- |
| 1 | matmul | m by k | k by n | m by n |
| 2 | add | m by n | m by n | m by n |
| 3 | scale | m by n | empty | m by n |
| 4 | relu | m by n | empty | m by n |
| 5 | softmax, by row | m by n | empty | m by n |
| 6 | reduce, sum by row | m by n | empty | m by 1 |

Type 1 (`f16`) requires exactly representable finite binary16 inputs, including scale, widened to F32. Type 2 (`i8`) accepts integers from -128 through 127, widened to I32. Row softmax requires type 1. Results remain wide. Each dimension is in 1..256. Only matmul may have k other than 1. Each of A, B and output has at most 65,536 lanes. With 4 bytes per lane, the three buffers together occupy at most 786,432 bytes. This budget covers tensor payloads. Host snapshots, reference output, framing, driver allocations and process memory are additional.

The largest absolute integer dot is bounded by 256 × 128² = 4,194,304. The half-product sum is bounded in exact arithmetic by 256 × 65,504², far below F32 overflow. The CPU rounds each floating addition to F32 in increasing order. The kernel disables contraction. The verifier checks all output cells for correct type, byte count, finiteness and exact numerical parity, treating signed zeros as equal. A separate control exercises negative-zero scale. Softmax subtracts the row maximum and allows absolute error up to `1e-5 + 1e-5 * abs(reference)` per cell, probabilities in [0,1] and absolute row-sum error up to 2e-5. Math libraries and device drivers can differ within this tolerance.

## Authority and failure handling

The trusted path includes the host, scalar twin, pinned pure modules and trusted local checkout. The manifest digest is anchored in `packages/fungi/core/tensor-plugin/artifacts.mjs`. The host verifies the module bytes before instantiation and refuses imports. It checks the native manifest and executable before spawning. Replacing the host code, racing the executable path or controlling the OS or driver is outside this protection. Keep the installation write-protected when it is used. Running the standalone worker bypasses the host. A child process under the same Windows user does not provide OS-level confinement.

Only the integer verdict 1 permits progress. The private K3 codes 0 and -1 withhold work for unknown and denied cases respectively. The raw Wasm i32 ABI is internal. Call the host API for validation before conversion. The compiler also emits two trap helpers.

1. `admitTensorK3` checks operation and type, rank 2, dimensions, contiguous row strides in lanes, zero offset, 4-byte alignment, exact element counts, 32-bit accumulator and arena size. Products and sums are formed only after bounds checks.
2. `admitTensorDeviceK3` requires one matching NVIDIA GeForce RTX 2060, verified by the surrounding host and worker using name and PCI bus. The pure gate checks a 90 °C slowdown setting, temperature 1–69 °C, 190 W default power, configured 105–115 W limit, positive draw at or below that limit, 0–65% utilisation and 1,088–6,144 MiB free. The monitored thermal, slowdown, power brake and software power-cap flags must all be inactive. The two system observations in each sample must finish within 2,000 ms. Sample age measures host acquisition time, with no device timestamp guarantee. No settings are changed.
3. Before worker launch, at the READY barrier before upload and dispatch, and after worker exit, the host requires fresh telemetry. It sends G only after the second check. An unexpected diagnostic, payload overrun, malformed reply, exit error or missed 10-second worker deadline withholds the result. The timer cannot pre-empt in-flight GPU commands. The one-job limit and minimum 6 ms pause are local to the loaded module. Other processes remain independent.
4. `admitTensorCompletionK3` requires 1–20,000 µs reported dispatch, upload-through-readback time at least as large and at most 2,000,000 µs, and complete verification coverage. Worker timings are diagnostic and untrusted. Full CPU comparison independently decides numerical correctness.

The Rust worker loads the system OpenCL library, checks NVIDIA identity, compiles only its embedded source and uses an in-order queue. It accepts two concatenated little-endian widened arrays of derived lengths, then one control byte followed by EOF. It returns a bounded DONE header and the exact output payload. This is a scalar OpenCL kernel operating on F32 and I32 lanes. No use of dedicated Tensor Cores has been demonstrated.

## Rebuild and verify

Use an already built Galerina compiler and the pinned Node version. The default build command reassembles WAT and Wasm in memory, compares every byte and compares the reconstructed manifest. An intentional source change requires running the build with `--write`, reviewing the manifest and updating the independent digest in the host. Never auto-approve a changed digest.

```powershell
$p = 'packages/fungi/core/tensor-plugin'
node galerina.mjs check "$p/src/tensor.fungi" --strict-types --strict-governance
node galerina.mjs check "$p/examples/matmul.fungi" --strict-types --strict-governance
node "$p/wasm/build.mjs"
node --test "$p/tests/cpu.test.mjs" "$p/tests/gates.test.mjs" "$p/tests/host.test.mjs"
node "$p/tests/gpu-benchmark.mjs"
node "$p/tests/check-doc.mjs" ../AGENTS/skills/anti-drift/scripts/drift-check.mjs
```

Run the commands twice. The document check invokes the shared scanner's read-only exports, compares tables against sibling architecture documents and includes a missing-file negative control. The standalone scanner's self-tests remove temporary files and are excluded from this no-delete review.

For an independent native rebuild, use Rust 1.98.1 x86_64-pc-windows-msvc in a fresh disposable copy of the native directory. Compare the result to the recorded digest before launching anything.

```powershell
rustc --edition=2024 -D warnings -C opt-level=2 -C strip=symbols -C panic=abort -C link-arg=/DEBUG:NONE -C link-arg=/Brepro worker.rs -o worker.exe
Get-FileHash -Algorithm SHA256 -LiteralPath worker.exe
```

## Measurements

Both final passes had clean strict checks, byte-identical builds and 32 passing unit and mutation tests. Each pass checked 753,490 shape and layout cases, 7,776,000 device cases and 8,748 completion cases. The grid exhausts the chosen boundary sets, with single and pairwise layout variations. It found zero mismatches, incorrect admissions or traps. All 13 separately compiled mutants failed the behavior assertion as expected.

The first JSON capture is an initial 17-job qualification run. The two final captures add the compiled example and signed-zero controls after tightening diagnostic rejection and preserving the sign of the floating scale. Each final pass includes 11 rectangular operation/type combinations, six square products and two controls. Every one of the 172,233 output cells per pass was checked. The largest error was 1.4901161193847656e-8 in softmax. All other numerical comparisons were exact.

The CPU time is the median of 21 scalar calls on widened inputs after three warmups. Each GPU entry is a single observation. Dispatch is measured from enqueue through clFinish using the worker's host clock. Transfer includes upload, dispatch and readback. Full time additionally includes input handling, three pairs of system queries, a fresh process and OpenCL setup, the CPU twin, verification and pacing. Timing differences do not isolate the cost of any one of these steps. Temperature and watts are the largest of three samples per job. Instantaneous peaks can be higher.

| Run | Type | Square size | CPU ms | Dispatch ms | Transfer ms | Full ms | CPU / full | °C | W |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | f16 | 64 | 0.7899 | 0.091 | 0.798 | 1784.9539 | 0.00044253 | 48 | 51.93 |
| 2 | i8 | 64 | 0.6807 | 0.070 | 0.847 | 1846.9109 | 0.00036856 | 48 | 51.92 |
| 2 | f16 | 128 | 6.3292 | 0.083 | 0.814 | 1766.4342 | 0.0035830 | 48 | 39.64 |
| 2 | i8 | 128 | 5.0569 | 0.105 | 0.849 | 1780.4748 | 0.0028402 | 48 | 51.84 |
| 2 | f16 | 256 | 52.0937 | 0.144 | 1.005 | 1925.4567 | 0.027055 | 48 | 51.87 |
| 2 | i8 | 256 | 43.4741 | 0.157 | 1.256 | 1849.7800 | 0.023502 | 48 | 52.00 |
| 3 | f16 | 64 | 0.7958 | 0.087 | 0.859 | 1842.7342 | 0.00043186 | 48 | 39.49 |
| 3 | i8 | 64 | 0.6459 | 0.102 | 0.832 | 1698.8621 | 0.00038020 | 49 | 39.49 |
| 3 | f16 | 128 | 6.3229 | 0.070 | 0.896 | 1785.0361 | 0.0035422 | 48 | 39.65 |
| 3 | i8 | 128 | 5.0698 | 0.099 | 0.866 | 1724.6651 | 0.0029396 | 49 | 39.56 |
| 3 | f16 | 256 | 54.2606 | 0.143 | 1.016 | 2024.8666 | 0.026797 | 49 | 51.88 |
| 3 | i8 | 256 | 43.1499 | 0.145 | 0.960 | 1990.0226 | 0.021683 | 49 | 51.90 |

[Qualification](../../packages/fungi/core/tensor-plugin/bench/run-1.json) · [Final pass 1](../../packages/fungi/core/tensor-plugin/bench/run-2.json) · [Final pass 2](../../packages/fungi/core/tensor-plugin/bench/run-3.json)

Raw JSON includes CPU p95, dispatch, transfer and end-to-end rates in GFLOPS for floating operations or TOPS for integer operations. A multiply-add counts as two operations. Relative throughput is CPU time divided by compared time. A value below 1 indicates lower throughput. The next useful experiment is to time each host step and evaluate bounded batching with fresh admission and independent verification. A full serial CPU recomputation places a lower bound on verified latency.
