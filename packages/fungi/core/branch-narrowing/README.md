# @galerina/branch-narrowing

Branch-sensitive interval narrowing certificates for signed 32-bit integers. This package addresses part of the high-priority interval and relational verification work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/branch_narrowing.fungi` compiles to zero-import WASM and independently checks each narrowing step, branch join, obligation, and counterexample.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem has `variables`, `paths`, `obligations`, and `immutable`.

- `variables` contains 1 to 16 inclusive intervals `[lower, upper]` of signed 32-bit integers.
- `paths` contains 1 to 8 alternative branch paths. Each path contains 0 to 32 conditions `{ left, op, right, branch }`. `left` is a zero-based variable index. `op` is `<`, `<=`, `>`, `>=`, `==`, or `!=`. `right` is `{ constant }` or `{ variable }`. `branch` is `true` for the true branch and `false` for the false branch.
- `obligations` contains 1 to 16 requirements: `{ kind: "range", variable, lower, upper }` or `{ kind: "compare", left, op, right }`.
- `immutable` is K3 evidence that the supplied values remain unchanged along the paths. Only `+1` permits a proof.

## Certificates

Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the generator.

The checker verifies up to four rounds of narrowing per path. Both sides of a comparison between variables are narrowed from the same preceding state. An empty interval list marks an unreachable path and must end that path's steps. The certificate also records the smallest interval enclosing each variable across reachable paths.

- A `safe` certificate proves every obligation separately on every reachable path.
- A `counterexample` certificate supplies concrete values satisfying a path and violating an obligation.
- An `unreachable` certificate shows that interval analysis found every path empty.
- An `inconclusive` certificate records a valid analysis that does not prove every obligation.

Only a verified safety certificate returns `+1`. Verified counterexamples and unreachable problems return `-1`. Missing or inconclusive evidence returns UNKNOWN.

## Use

```js
import { proveBranchNarrowing } from "./host/index.mjs";

const result = proveBranchNarrowing({
  problem: {
    variables: [[-10, 20], [0, 8]],
    paths: [[
      { left: 0, op: ">=", right: { constant: 0 }, branch: true },
      { left: 0, op: "<", right: { variable: 1 }, branch: true },
    ]],
    obligations: [{ kind: "range", variable: 0, lower: 0, upper: 7 }],
    immutable: 1,
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyBranchNarrowingCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveBranchNarrowing` also accepts an optional `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied branch paths and is not wired into the compiler pipeline. The trusted caller supplies immutability evidence. Intervals do not retain every correlation or interior disequality, and counterexample search is bounded. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/branch_narrowing.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/branch-narrowing.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/branch_narrowing.fungi.mutations.json`.
