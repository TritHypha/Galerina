# Galerina tensor plugin

## Persistent Tensor Core experiment

The current GPU path supports a bounded series of exact matrix products. CPU remains the default. Public backend names are `cpu`, `opencl-scalar` and `cuda-ptx-tc`. The old `gpu` spelling selects OpenCL. `auto` keeps the earlier OpenCL routing and falls back to CPU on initial telemetry refusal. A forced CUDA request never silently changes backend. Use the explicit OpenCL path for small or irregular jobs. The original OpenCL worker still takes one job at a time. Both paths now observe the device through NVML.

From an ES module in the repository root, with Node 24.22.2 on Windows x64 and the checked native files installed, try a two-job batch.

```js
import {createTensorSession} from "./packages/fungi/core/tensor-plugin/index.mjs";
const n = 256;
const request = {
  op:"matmul", dtype:"i8", m:n, n, k:n, scale:1,
  a:new Int32Array(n*n).fill(2), b:new Int32Array(n*n).fill(-3)
};
const session = createTensorSession();
try {
  const result = await session.batch([request,request], {verify:"freivalds"});
  console.log(result[0].output[0], result[0].receipt); // -1536
} finally {
  await session.close();
}
```

For a single request, use `session.run(request,{verify:"full"})` inside the same lifetime. The one-shot `runTensor` API with backend `cuda-ptx-tc` closes the child before returning. A cold process adds startup and JIT time. Close explicit sessions in a finally block. Session admission serialises jobs within this loaded host module only. A resident CUDA worker retains the module’s GPU slot between calls. Even while idle it prevents additional workers from accumulating. The hardware exercise checks rejection of another session and release on shutdown. An idle session releases its child after ten seconds and the next job starts a fresh child. Each process serves at most 256 products. Explicit close ends the session.

### Verification contract

Every CUDA input has rank two with complete 16-wide tiles. Each dimension ranges from 16 through 512. The required scale field is 1. Use dense numeric arrays or whole fixed, unshared Int32Array or Float32Array inputs. Signed i8 values range from -128 to 127. Half inputs are restricted to those same integers divided by eight. Inputs outside this exact grid are refused on the CUDA path. This restriction permits exact agreement across different accumulation orders. The original OpenCL path retains the broader half domain with its original shape limits.

For i8, each dot product has magnitude at most 512 × 128² = 8,388,608. For half inputs the same bound holds after multiplying the output by 64. Each product and partial sum on this grid is exactly representable in F32. Every candidate must have the declared number of finite cells and remain on this grid within its specific k bound. The CPU computes every output independently using a pinned fixed-memory Wasm SIMD implementation. The benchmark also compares with the original scalar reference on each measured input.

In full mode a mismatch rejects the whole batch. Freivalds mode adds a rejection step before that exact comparison. Once the complete candidate is in host-owned memory, the host draws a fresh vector of independent uniform 18-bit integers in each of four rounds. In scaled integer units, it compares A(Br) with Cr. The largest intermediate absolute sum is bounded by 512² × 128² × (2¹⁸ − 1), below 2⁵⁰. No floating tolerances or modular reductions enter this comparison.

For a fixed incorrect product, take a nonzero coefficient of a nonzero row of AB − C. Conditional on the other coordinates, at most one value for the corresponding coordinate can cancel that row. Each round therefore misses with probability at most 2⁻¹⁸ under independent uniform draws. Four rounds give at most 2⁻⁷² for the projection alone. A positive projection cannot authorise a result. Exact comparison still runs, so the full verifier remains cubic. A projection-only approval would violate the existing passive-offload contract.

### Device and process boundary

The CPU composes the original tensor telemetry gate with the shared GPU governor, memory-envelope gates and two new pure flows, `admitMatrixK3` and `admitMatrixResultK3`. Each product uses at most 3 MiB of widened tensor payload and a batch of one to four jobs at most 12 MiB. The native worker allocates a single 2 MiB device arena and one 2 MiB host staging buffer. It clears device memory between products before signalling completion. The CPU verifier has 48 fixed Wasm pages, cleared after each use. These limits concern payloads only. Driver allocations, runtime memory, extra host copies and OS processes are outside those byte counts.

The observer is a trusted pinned Node-API module built from Rust. It loads the system NVML library and binds a single RTX 2060. It rereads temperature, slowdown threshold, current power draw, default and configured limits, utilisation, memory and clock events. Bit zero records GPU idle. Every other event bit withholds work. The observer runs before startup, before each dispatch and after each reply. Temperature must be below 70 °C. Power draw must stay within the existing 105–115 W configured ceiling. The governor can tighten the 20 ms slice or widen the 6 ms minimum gap. No driver setting is changed. NVML access is synchronous. The host can reject a late sample but cannot interrupt a stuck in-process driver call.

The SHA-256-pinned Rust child loads the system CUDA driver, requires compute capability 7.5 and matches the PCI bus with the independent observer. Embedded sm_75 PTX supplies only two entry points, product_f16 and product_s8. Each warp computes a 16-by-16 tile with WMMA. The host packs B in column order. No caller-supplied module or pointer enters the driver. Driver load, successful launch, synchronisation, readback and independent comparisons support the execution claim. There is no independent hardware-counter or SASS trace.

Each request uses five little-endian words (sequence, type, m, n, k), then the two packed tensors. The worker replies READY with the sequence. Only a fresh admitted observation permits G. DONE identifies sequence, type and three microsecond measurements followed by exactly 4mn bytes. An all-zero header requests shutdown. Unexpected output, error streams, mismatches or expired evidence retire the process and reject the request. A subsequent valid request starts over. The host applies a ten-second job deadline, a two-second freshness limit and a two-second shutdown timer. OS and driver stalls remain outside hard real-time guarantees. Same-user child isolation does not contain malicious native code. A trusted checkout and stable file paths are required.

### Rebuild and inspect

Use the original strict build sequence below, adding the matrix, GPU governance and memory-envelope sources. The build script also recreates the CPU SIMD verifier. Add the matrix test file to the three original unit suites. The benchmark explicitly exercises both OpenCL and CUDA, checks restart after malformed input, and prints machine-readable results.

```powershell
$p = 'packages/fungi/core/tensor-plugin'
node "$p/wasm/build.mjs"
node --test "$p/tests/cpu.test.mjs" "$p/tests/gates.test.mjs" "$p/tests/host.test.mjs" "$p/tests/matrix.test.mjs"
node "$p/tests/gpu-benchmark.mjs"
node "$p/tests/check-doc.mjs"
```

Rebuild native code only in a fresh scratch copy. From its native folder, use the three reviewed argument arrays in the native manifest with Rust 1.98.1 MSVC. Verify all three artifacts independently before use. Never auto-update a pin.

```powershell
$build = Get-Content -LiteralPath manifest.json -Raw | ConvertFrom-Json
foreach ($key in 'args','matrixArgs','observerArgs') {
  $flags = $build.$key
  rustc @flags
  if ($LASTEXITCODE -ne 0) { throw 'Native build failed' }
}
Get-FileHash -LiteralPath worker.exe,matrix.exe,observer.node
```

Driver references for review include [NVIDIA WMMA instructions](https://docs.nvidia.com/cuda/parallel-thread-execution/index.html#warp-level-matrix-instructions-wmma-mma), [primary contexts](https://docs.nvidia.com/cuda/cuda-driver-api/cuda_driver_api/group__CUDA__PRIMARY__CTX.html) and [NVML clock events](https://docs.nvidia.com/deploy/nvml-api/latest/api/group__nvmlClocksEventReasons.html).

### Paired measurements

The 512-square verified route ran at 6.47–7.87 times the scalar throughput, measured warm on rows with a scalar before/after ratio from 0.8 to 1.25. This ratio is a descriptive sensitivity check. The same CPU SIMD implementation used for independent verification, run alone, completed the work faster than the verified device route on every measured row. Keep the CPU default. The existing public CPU backend uses the scalar path. SIMD here is a separate timing control and verifier. The headline speedup over the initial scalar reference cannot be attributed solely to the accelerator.

Two full passes each compiled five pure modules with no strict errors or governance warnings. Two fresh CLI build directories matched the five pinned WAT/Wasm pairs. The package builder separately checked SIMD byte identity. In each pass all 47 tests passed with zero cancellations, skips or todos. There were 8,900,366 finite boundary probes, zero incorrect approvals and zero traps. All 24 compiled behavioral mutants were detected. The hardware exercise verified 43 CUDA and 19 fallback jobs per pass. Each pass checked 6,556,928 CUDA cells exactly. The OpenCL row-softmax tolerance below remains confined to the original fallback.

The [initial capture](../../packages/fungi/core/tensor-plugin/bench/tc-1.json) used separate operands for each verification policy. Two subsequent attempts stopped on the combined dispatch or transfer timing guard. No result from either attempt was admitted for that failed request. The old diagnostic did not record which bound fired. The revised diagnostic includes each stage. The final paired harness uses the same operands for both modes, three scalar warmups and two scalar controls. An [intermediate paired pass](../../packages/fungi/core/tensor-plugin/bench/verified-1.json) completed. A later paired attempt failed at request 28 on a 512-square half product. The worker reported 0.574 ms upload, 183.574 ms dispatch through host synchronisation and 0.251 ms readback. Another attempt stopped at request 24 with 0.649 ms upload, 76.009 ms dispatch and 0.557 ms readback. The 20 ms maximum stayed in force. The timing does not distinguish device time from host scheduling. The batch was withheld and the worker retired. The final series measures the scalar references before and after the entire sequence, avoiding multi-second idle periods between batches. No cap was raised. The earlier [series 1](../../packages/fungi/core/tensor-plugin/bench/series-1.json) and [series 2](../../packages/fungi/core/tensor-plugin/bench/series-2.json) captures preceded the single resident worker limit. The table covers the two fresh passes after that change. The passes below record completed attempts. Intermittent stalls remain a reliability concern. Values for an unstable CPU control should be treated as inconclusive.

| Pass | Type | N | Jobs | Check | Scalar ms | SIMD ms | Full call ms | Scalar / call | CPU before / after |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | f16 | 256 | 1 | full | 54.308 | 1.877 | 46.415 | 1.170 | 0.892 |
| 1 | f16 | 256 | 1 | freivalds | 54.308 | 1.877 | 46.587 | 1.166 | 0.892 |
| 1 | f16 | 256 | 4 | full | 211.208 | 7.447 | 186.248 | 1.134 | 0.992 |
| 1 | f16 | 256 | 4 | freivalds | 211.208 | 7.447 | 184.393 | 1.145 | 0.992 |
| 1 | i8 | 256 | 1 | full | 43.886 | 2.279 | 47.536 | 0.923 | 0.971 |
| 1 | i8 | 256 | 1 | freivalds | 43.886 | 2.279 | 47.728 | 0.919 | 0.971 |
| 1 | i8 | 256 | 4 | full | 177.964 | 8.839 | 187.547 | 0.949 | 0.993 |
| 1 | i8 | 256 | 4 | freivalds | 177.964 | 8.839 | 188.242 | 0.945 | 0.993 |
| 1 | f16 | 512 | 1 | full | 500.345 | 17.480 | 63.709 | 7.854 | 0.978 |
| 1 | f16 | 512 | 1 | freivalds | 500.345 | 17.480 | 63.544 | 7.874 | 0.978 |
| 1 | f16 | 512 | 4 | full | 2776.926 | 68.876 | 250.826 | 11.071 | 0.550 |
| 1 | f16 | 512 | 4 | freivalds | 2776.926 | 68.876 | 281.216 | 9.875 | 0.550 |
| 1 | i8 | 512 | 1 | full | 740.912 | 25.589 | 62.706 | 11.816 | 0.530 |
| 1 | i8 | 512 | 1 | freivalds | 740.912 | 25.589 | 77.494 | 9.561 | 0.530 |
| 1 | i8 | 512 | 4 | full | 2021.584 | 95.423 | 295.628 | 6.838 | 0.988 |
| 1 | i8 | 512 | 4 | freivalds | 2021.584 | 95.423 | 312.691 | 6.465 | 0.988 |
| 2 | f16 | 256 | 1 | full | 54.704 | 2.015 | 46.640 | 1.173 | 0.888 |
| 2 | f16 | 256 | 1 | freivalds | 54.704 | 2.015 | 46.029 | 1.188 | 0.888 |
| 2 | f16 | 256 | 4 | full | 206.186 | 7.299 | 186.426 | 1.106 | 0.970 |
| 2 | f16 | 256 | 4 | freivalds | 206.186 | 7.299 | 188.173 | 1.096 | 0.970 |
| 2 | i8 | 256 | 1 | full | 43.998 | 2.249 | 46.995 | 0.936 | 0.953 |
| 2 | i8 | 256 | 1 | freivalds | 43.998 | 2.249 | 47.453 | 0.927 | 0.953 |
| 2 | i8 | 256 | 4 | full | 179.001 | 8.978 | 185.989 | 0.962 | 0.995 |
| 2 | i8 | 256 | 4 | freivalds | 179.001 | 8.978 | 187.162 | 0.956 | 0.995 |
| 2 | f16 | 512 | 1 | full | 492.199 | 17.500 | 63.202 | 7.788 | 0.964 |
| 2 | f16 | 512 | 1 | freivalds | 492.199 | 17.500 | 63.116 | 7.798 | 0.964 |
| 2 | f16 | 512 | 4 | full | 2812.856 | 72.429 | 250.567 | 11.226 | 0.542 |
| 2 | f16 | 512 | 4 | freivalds | 2812.856 | 72.429 | 269.304 | 10.445 | 0.542 |
| 2 | i8 | 512 | 1 | full | 739.998 | 24.272 | 76.362 | 9.691 | 0.519 |
| 2 | i8 | 512 | 1 | freivalds | 739.998 | 24.272 | 77.844 | 9.506 | 0.519 |
| 2 | i8 | 512 | 4 | full | 2045.639 | 94.509 | 282.420 | 7.243 | 0.987 |
| 2 | i8 | 512 | 4 | freivalds | 2045.639 | 94.509 | 296.235 | 6.905 | 0.987 |

[Paired run 1](../../packages/fungi/core/tensor-plugin/bench/series-3.json) and [paired run 2](../../packages/fungi/core/tensor-plugin/bench/series-4.json) retain the detailed CPU, NVML, transfer, dispatch, verification and wall measurements. The full call clocks start before admission and cover all jobs, checks and duty gaps. Figures are totals per batch. The scalar column averages two calls. The SIMD control includes input preparation. Each mode was timed once per row per pass with full mode first, so close differences between the modes are inconclusive. Rows outside the ratio range remain in the table so control variation is visible. No 256-square speedup is claimed. Cold 16-square restart controls took 187.600 ms and 207.022 ms. Dispatch times measure driver enqueue through host synchronisation. Temperatures and power represent samples. NVML measurements on this PC took milliseconds. This experiment did not demonstrate microsecond sampling or a 50-fold throughput gain.

## Initial OpenCL baseline at revision 09f65e047

The following sections preserve the first experiment and its historical procedure. The new interface, admission and benchmarking instructions above supersede this section for current builds.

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
