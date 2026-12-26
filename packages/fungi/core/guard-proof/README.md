# @galerina/guard-proof

Proof-carrying certificates for `ensure`, array bounds and signed 32-bit overflow guards. This package addresses part of the high-priority proof-carrying verification work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/guard_proof.fungi` compiles to zero-import WASM and independently verifies each certificate.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem has `inputs`, `nodes`, and `immutable`.

- `inputs` contains 1 to 8 inclusive intervals `[lower, upper]` of signed 32-bit integers.
- `nodes` contains 1 to 32 operations. Inputs occupy the first slots, and each node defines the next slot. A node may refer only to an input or an earlier node.
- `immutable` is K3 evidence that the supplied inputs remain unchanged. Only `+1` permits a proof.

Supported nodes are:

- `{ op: "const", value }`
- `{ op, left, right }`, where `op` is `add`, `sub`, `mul`, `min`, or `max`
- `{ op: "ensure", value, lower, upper }`, requiring an inclusive range
- `{ op: "bounds", value, length }`, requiring an index from 0 to `length - 1`

Every addition, subtraction and multiplication carries a signed 32-bit overflow guard. An `ensure` or `bounds` node passes its value through. The program must contain at least one guard.

## Certificates

Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the generator.

- A `safe` certificate gives one step per node, with the resulting `range` and four endpoint `corners` for binary operations. Other operations have an empty `corners` list. The checker verifies every step and every guard.
- A `counterexample` certificate gives concrete inputs, the values of preceding nodes, and the first failing slot.
- An `inconclusive` certificate returns UNKNOWN.

Only a verified safety certificate returns `+1`. A verified counterexample returns `-1`.

## Use

```js
import { proveGuards } from "./host/index.mjs";

const result = proveGuards({
  problem: {
    inputs: [[0, 5], [1, 3]],
    nodes: [
      { op: "add", left: 0, right: 1 },
      { op: "bounds", value: 2, length: 9 },
    ],
    immutable: 1,
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyGuardCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveGuards` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied straight-line programs and is not wired into the compiler pipeline. The trusted caller supplies immutability evidence. Intervals do not retain correlations between values, and counterexample search is bounded. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/guard_proof.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/guard-proof.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/guard_proof.fungi.mutations.json`.
