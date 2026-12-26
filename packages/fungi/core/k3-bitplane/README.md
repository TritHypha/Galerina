# @galerina/k3-bitplane

Verified two-bitplane K3 lowering for the passive GPU-shaping layer. This package addresses the passive GPU-shaping item in Galerina's TODO. The generator in `host/solver.mjs` is untrusted. The checker in `src/k3_bitplane.fungi` compiles to zero-import WASM and independently verifies each certificate.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem declares `schema: "fungi.gir.v2"` and an `encoding`.

- `inputs` contains 1 to 4 vectors of equal length, from 1 to 256 lanes. With `encoding: "internal"`, lanes are `+1`, `0` or `-1`. With `encoding: "wire"`, lanes are `+1`, `-128` or `-1`. Mixed encodings are denied.
- `nodes` contains 0 to 8 operations. Inputs occupy the first slots, and each node defines the next slot. A node may refer only to an input or an earlier node. `result` selects the vector returned.
- `{ op: "meet", left, right }` computes the K3 minimum, `{ op: "join", left, right }` computes the K3 maximum, and `{ op: "negate", value }` reverses `+1` and `-1` while preserving `0`.
- `purity`, `uniform`, `bounded` and `simd` are K3 evidence values. `effectCount` is the number of declared effects, from 0 to 8.
- `storage` must be `"transient"`, and `publicData` must be `+1`. Stored governance verdicts and secret data are denied. Unknown data classification withholds the result.
- `generation` and `currentGeneration` are positive signed 32-bit integers and must be equal.
- `byteBudget` is the maximum packed buffer size, from 0 to 768 bytes.

## Certificates and lowering

The certificate is bound by SHA-256 to the complete problem.

A loop is tagged `lockstep-pure` only when purity, uniform control, bounded execution and SIMD support are all verified, the loop has no effects, and its buffer fits within `byteBudget`. Otherwise the certificate retains scalar execution, and the overall result is UNKNOWN.

In bitplane mode, each vector has a positive plane and a negative plane. `(1, 0)` represents `+1`, `(0, 1)` represents `-1`, and `(0, 0)` represents UNKNOWN. `(1, 1)` is invalid. Each plane occupies 16 bytes for up to 128 lanes and 32 bytes for 129 to 256 lanes. Planes are contiguous and 16-byte aligned, and unused lanes must be zero. The checker verifies every lane of every input and intermediate vector against scalar K3 semantics, as well as the returned values and their canonical wire encoding.

The host emits a zero-import WASM SIMD kernel from a verified bitplane certificate. The kernel checks its inputs for invalid pairs before computing outputs. The host runs the kernel with cleared intermediate and output planes and compares the complete buffer with the certificate.

Invalid input, forged certificates, missing authorization and cancellation release no report.

## Use

```js
import { checkK3Bitplane } from "./host/index.mjs";

const result = checkK3Bitplane({
  problem: {
    schema: "fungi.gir.v2",
    encoding: "internal",
    inputs: [[1, 0, -1], [1, 1, 0]],
    nodes: [{ op: "meet", left: 0, right: 1 }],
    result: 2,
    purity: 1,
    effectCount: 0,
    uniform: 1,
    bounded: 1,
    simd: 1,
    storage: "transient",
    publicData: 1,
    generation: 1,
    currentGeneration: 1,
    byteBudget: 768,
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyK3BitplaneCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `checkK3Bitplane` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

`node host/cli.mjs <problem.json>` runs the same check on a local JSON problem.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied bounded loops and relies on the caller's declared purity, uniformity, bounds, data classification and generation evidence. It is not wired into the compiler pipeline, SLIDE or a GPU backend. The SHA-256 binding detects a mismatch; it does not authenticate the generator or protect stored governance verdicts. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/k3_bitplane.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/k3-bitplane.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/k3_bitplane.fungi.mutations.json`.
