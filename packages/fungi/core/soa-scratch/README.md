# @galerina/soa-scratch

Verified reusable flat structure-of-arrays (SoA) scratch pools. This package addresses part of the medium-priority GIR optimization work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/soa_scratch.fungi` compiles to zero-import WASM and independently verifies every layout and access.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem contains `workers`, `capacity`, `leases` and `operations`.

- `workers` is the number of private worker pools, from 1 to 4. Workers never share scratch storage.
- `capacity` is the number of signed 32-bit cells in each worker pool, from 0 to 256.
- `leases` contains 1 to 16 leases ordered by nondecreasing `begin`. Each lease has `worker`, `rows` (1 to 32), `columns` (1 to 8 types, each `i8`, `i16` or `i32`), `begin`, `end` and `reuse`.
- A lease is live during the half-open interval from `begin` to `end`, within logical times 0 to 64.
- `reuse` is `+1` when the lease may reuse released cells, `0` when that evidence is unknown, and `-1` when reuse is forbidden.
- `operations` contains 0 to 128 reads and writes ordered by nondecreasing `time`. Each operation names its `lease` index, `worker`, `generation`, `column`, `row` and `time`. A write also has a `value` that must fit the column type.

Each worker numbers its leases starting at generation 1. Every column is contiguous and its stride is the row count rounded up to a multiple of four cells. Every lease starts at a multiple of four cells, giving 16-byte alignment for each column.

## Certificates and execution

Leases are placed in input order. A lease with reuse evidence `+1` takes the lowest aligned offset that does not overlap a live lease of the same worker. Other leases start at that worker's high-water mark, using only cells that have never been allocated. A lease that does not fit is denied.

The certificate carries a SHA-256 binding to the complete problem, one layout per lease and one address per operation. The binding detects a mismatch; it does not authenticate the generator.

After verifying the certificate, the host executes the operations on private `Int32Array` pools. Reading a cell that the current lease has not written is denied. When a lease ends, the host clears all of its cells, including padding, and checks that they are zero. The report contains the layouts, addresses, read results and storage counts. The host is part of the trusted boundary.

If a valid certificate never reuses previously allocated cells, the result is UNKNOWN with exit `-1` and an advisory report. Invalid problems, invalid certificates, missing authorization and cancellation release no report.

## Use

```js
import { checkSoaScratch } from "./host/index.mjs";

const result = checkSoaScratch({
  problem: {
    workers: 1,
    capacity: 8,
    leases: [
      { worker: 0, rows: 2, columns: ["i8", "i32"], begin: 0, end: 1, reuse: 1 },
      { worker: 0, rows: 2, columns: ["i16", "i32"], begin: 1, end: 2, reuse: 1 },
    ],
    operations: [
      { op: "write", lease: 0, worker: 0, generation: 1, column: 0, row: 0, time: 0, value: 7 },
      { op: "read", lease: 0, worker: 0, generation: 1, column: 0, row: 0, time: 0 },
    ],
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifySoaScratchCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `checkSoaScratch` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

Run the local read-only command from this package directory:

```text
node host/cli.mjs <problem.json>
```

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/soa_scratch.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/soa-scratch.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/soa_scratch.fungi.mutations.json`.
