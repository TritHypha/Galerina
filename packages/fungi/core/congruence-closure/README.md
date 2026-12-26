# @galerina/congruence-closure

Congruence-closure certificates across immutable `let` bindings and pure flows. This package addresses part of the high-priority relational verification work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/congruence_closure.fungi` compiles to zero-import WASM and independently checks each proof step and model.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem has `flows`, `terms`, `equalities`, `disequalities`, `query`, and `immutable`.

- `flows` declares 0 to 16 flows as `{ arity, pure }`. Arity is 0, 1, or 2. `pure` is K3 evidence that the flow is total, deterministic, and free of effects. Only `+1` permits a proof.
- `terms` contains 1 to 32 terms, identified by their zero-based positions:
  - `{ kind: "symbol", id }`, with an input identifier from 0 to 1000000.
  - `{ kind: "constant", value }`, with an integer from -1000000 to 1000000.
  - `{ kind: "let", target }`, an immutable alias of an earlier term.
  - `{ kind: "call", flow, args }`, applying a declared flow to earlier terms.
- `equalities` and `disequalities` each contain 0 to 32 pairs of term positions.
- `query` is the pair of term positions whose equality is requested.
- `immutable` is K3 evidence that the supplied bindings and values remain unchanged. Only `+1` permits a proof.

## Certificates

Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the generator.

- An `equality` certificate contains up to 256 proof steps and a model. Steps use reflexivity, aliases, repeated constants or symbols, declared equalities, symmetry, transitivity, or congruence. Each premise must refer to an earlier step. The final step must prove the query.
- A `counterexample` certificate contains a model satisfying every constraint in which the query terms differ.
- An `inconsistent` certificate proves that the constraints equate two different constants or violate a declared disequality.

A model assigns every term an integer from -1000000 to 1000032. The checker verifies constants, aliases, repeated symbols, pure-flow congruence, equalities, and disequalities. An equality certificate also requires a model, so contradictory assumptions cannot release a proof.

Only a verified equality certificate returns `+1`. Verified counterexamples and inconsistencies return `-1`. Missing evidence returns UNKNOWN.

## Use

```js
import { proveCongruence } from "./host/index.mjs";

const result = proveCongruence({
  problem: {
    flows: [{ arity: 1, pure: 1 }],
    terms: [
      { kind: "symbol", id: 0 },
      { kind: "symbol", id: 1 },
      { kind: "let", target: 0 },
      { kind: "call", flow: 0, args: [2] },
      { kind: "call", flow: 0, args: [1] },
    ],
    equalities: [[0, 1]],
    disequalities: [],
    query: [3, 4],
    immutable: 1,
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyCongruenceCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveCongruence` also accepts an optional `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package checks a caller-supplied term graph and is not wired into the compiler pipeline. The trusted caller supplies purity and immutability evidence. Flows are treated as uninterpreted total functions; the checker does not reason about arithmetic identities or injectivity. If the generator exceeds the proof-step limit, it withholds a certificate. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/congruence_closure.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/congruence-closure.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/congruence_closure.fungi.mutations.json`.
