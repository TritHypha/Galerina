# @galerina/loop-induction

Symbolic induction certificates for bounded ascending and descending array loops. This package addresses part of the high-priority loop-verification work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/loop_induction.fungi` compiles to zero-import WASM and independently derives the loop envelope from the caller's problem.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Loop model

A problem has `direction`, `initial`, `step`, `limit`, `length`, `fuel`, `indexStable`, `lengthStable`, and `accesses`.

- `ascending` continues while `index < limit` and adds `step` after each body execution.
- `descending` continues while `index > limit` and subtracts `step` after each body execution.
- `initial`, `step`, `limit`, and `length` are inclusive integer intervals `{ min, max }`. Initial values, limits, and lengths range from 0 to 1000000. Steps range from 1 to 1000000.
- `fuel` is the iteration budget, from 0 to 1000000.
- `indexStable` and `lengthStable` are K3 evidence that the body does not otherwise change the index or the array length. Only `+1` permits a proof.
- `accesses` contains 1 to 8 integer offsets from -1000000 to 1000000. Each iteration reads `array[index + offset]` for every offset.

The checker proves that every body entry stays within an index interval, every access is within the smallest declared array length, and the worst-case number of iterations fits within the fuel. The final update cannot overflow a signed 32-bit integer. A loop that never executes performs no accesses.

## Certificates

Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the generator.

- An `induction` certificate contains the exact envelope: `trips`, `lowerIndex`, `upperIndex`, `terminalMin`, and `terminalMax`.
- A `counterexample` certificate gives concrete values within the declared intervals and identifies an unsafe first or last access, or an execution that exceeds the fuel.

Only a verified induction certificate returns `+1`. A verified counterexample returns `-1`. If the conservative interval envelope cannot establish safety and no counterexample is verified, the result is UNKNOWN. Missing or incomplete counterexample evidence also returns UNKNOWN.

## Use

```js
import { proveLoopInduction } from "./host/index.mjs";

const result = proveLoopInduction({
  problem: {
    direction: "ascending",
    initial: { min: 0, max: 2 },
    step: { min: 1, max: 3 },
    limit: { min: 8, max: 10 },
    length: { min: 10, max: 12 },
    fuel: 10,
    indexStable: 1,
    lengthStable: 1,
    accesses: [0],
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyLoopCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveLoopInduction` also accepts an optional `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package checks a supplied loop description and is not wired into the compiler pipeline. It does not extract loops or stability evidence from source code; the trusted caller supplies those facts. It never removes runtime checks. Interval analysis treats the inputs independently and can withhold a proof for a safe loop. The generator searches only interval endpoints for counterexamples. This package does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/loop_induction.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/loop-induction.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/loop_induction.fungi.mutations.json`.
