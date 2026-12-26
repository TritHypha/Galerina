# @galerina/wgsl-backend

Verified WGSL lowering and passive routing for Phase 23. The generator in `host/solver.mjs` is untrusted. The checker in `src/wgsl_backend.fungi` compiles to zero-import WASM and independently verifies each certificate. Routing uses the pinned `packages/fungi/core/passive-offload/` module.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Kernels

A problem declares `schema: "fungi.gir.v2"` and one of two kernels.

- `{ kind: "k3", encoding, length, inputCount, nodes, result }` describes a parallel K3 computation. `length` is 1 to 2097152 lanes and `inputCount` is 1 to 4. With `encoding: "internal"`, inputs are `+1`, `0` or `-1`. With `encoding: "wire"`, inputs are `+1`, `-128` or `-1`. Up to 8 nodes perform `meet`, `join` or `negate`, referring only to inputs or earlier nodes. The shader writes internal K3 values, or `-128` if an input lane is invalid.
- `{ kind: "matmul", rows, inner, cols }` multiplies row-major integer matrices. Each dimension is 1 to 1024. Input values must be between -255 and 255, which keeps every product and sum within signed 32-bit range. The shader writes `2147483647` if an input is outside that range.

The problem also declares:

- `purity`, `uniform` and `bounded`, as K3 evidence, and `effectCount`, from 0 to 8.
- `storage`, which must be `"transient"`, and `publicData`, which must be `+1`.
- `generation` and `currentGeneration`, positive signed 32-bit integers that must be equal.
- `byteBudget`, the maximum total size of all storage buffers, from 0 to 41943040 bytes.
- `routing`, containing the telemetry and capability fields shown below.

## Certificates and routing

The certificate is bound by SHA-256 to the complete problem. The checker verifies buffer bindings, byte sizes, dispatch dimensions, lowered operations, routing work units and the exact WGSL text. Each buffer is a separate binding: inputs are read-only and the final output binding is writable. The shader checks invocation and buffer bounds.

The host derives routing work units from the kernel dimensions and calls `selectComputeTier` in the passive offload module, with tensor cores disabled. Only Tier 2 releases a WGSL shader and its SHA-256. CPU routes, including kernels whose purity, uniformity, bounds or buffer budget are unverified, return UNKNOWN without a shader. Thermal and invalid routing refusals deny the request.

An optional `shaderPin` requires the released shader to match a previously recorded SHA-256.

## Use

```js
import { checkWgslBackend } from "./host/index.mjs";

const result = checkWgslBackend({
  problem: {
    schema: "fungi.gir.v2",
    kernel: { kind: "matmul", rows: 128, inner: 128, cols: 128 },
    purity: 1,
    effectCount: 0,
    uniform: 1,
    bounded: 1,
    storage: "transient",
    publicData: 1,
    generation: 1,
    currentGeneration: 1,
    byteBudget: 41943040,
    routing: {
      estCpuUs: 10000,
      estGpuTotalUs: 1000,
      hasSimd: 1,
      hasGpuShader: 1,
      gpuTempC: 50,
      gpuSlowdownTempC: 90,
      gpuPowerW: 60,
      gpuBoardLimitW: 160,
      gpuUtilPct: 30,
      gpuThrottleFlags: 0,
      cpuTempC: 50,
      telemetryAgeMs: 10,
      gpuPresent: 1,
    },
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyWgslBackendCertificate({ problem, certificate, authorize })` checks a supplied certificate.

`verifyWgslResult({ problem, certificate, inputs, output, executedShaderSha256, telemetry, authorize })` rechecks the certificate and independently computes every output on the CPU. It also calls `verifyOffloadResult` with the post-execution `telemetry` fields `gpuTempC`, `gpuSlowdownTempC`, `gpuPowerW`, `gpuBoardLimitW`, `gpuUtilPct`, `gpuThrottleFlags`, `cpuTempC` and `telemetryAgeMs`. An incomplete output whose present values are correct returns UNKNOWN. Incorrect values, invalid inputs and shader mismatches return DENY.

All three functions accept an optional `AbortSignal` as `signal`. `checkWgslBackend` also accepts an optional synchronous `solve(problem, binding, tier)` function. Authorization is requested at the start and again before release, and the pinned artifacts are reloaded before release.

`node host/cli.mjs <problem.json>` runs the check on a local JSON problem.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied bounded kernels and relies on the caller's declared purity, uniformity, bounds, data classification, generation and telemetry evidence. It does not dispatch GPU work and is not wired into the compiler pipeline, SLIDE or a WebGPU runtime. The tests translate the restricted generated WGSL into JavaScript for CPU simulation; they do not run a WebGPU compiler. The SHA-256 binding detects a mismatch; it does not authenticate the generator or protect stored governance verdicts. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/wgsl_backend.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/wgsl-backend.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/wgsl_backend.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
