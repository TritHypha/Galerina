# @galerina/relational-proof

Bounded integer difference-constraint solving with an independent certificate checker. This package addresses part of the high-priority relational solver work in the Rattle-derived compiler section of Galerina's roadmap. The solver in `host/solver.mjs` is untrusted. The checker in `src/relational_proof.fungi` compiles to zero-import WASM and verifies each certificate against the caller's problem.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem and certificates

A problem has `variables` (1 to 16), `constraints` (up to 64), `branches` (up to 32), and one `goal`. An edge `{ from, to, bound }` means `x[to] - x[from] <= bound`. Node `0` is the constant zero, and variables are numbered from `1` to `variables`. Edge bounds are integers from -1000 to 1000.

A branch `{ variable, relation, bound }` narrows one variable by `lt`, `le`, `gt`, or `ge` against an integer from -999 to 999. Strict relations are converted to integer difference constraints. Branch indices in a certificate follow the explicit constraints, in the order the branches were supplied.

- An `entailment` certificate is a connected path from the goal's `from` node to its `to` node whose summed weight is at most the goal bound. An empty path proves a reflexive goal with a nonnegative bound.
- A `counterexample` certificate gives an assignment that satisfies every assumption and violates the goal.
- An `inconsistent` certificate is a closed path with negative total weight.

Paths contain at most 17 edges. Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the solver.

Only a verified entailment returns `+1`. A verified counterexample or verified inconsistent assumptions returns `-1` with a distinct reason. An entailment establishes logical implication; it does not separately establish that the assumptions are satisfiable. The included solver checks for inconsistent assumptions first.

## Use

```js
import { proveRelationalProblem } from "./host/index.mjs";

const result = proveRelationalProblem({
  problem: {
    variables: 3,
    constraints: [
      { from: 1, to: 2, bound: 2 },
      { from: 2, to: 3, bound: 3 },
    ],
    branches: [{ variable: 1, relation: "lt", bound: 5 }],
    goal: { from: 0, to: 3, bound: 9 },
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyRelationalCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveRelationalProblem` also accepts an optional `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package is not wired into the compiler pipeline and never removes runtime checks. It supports only bounded difference constraints, not general linear arithmetic. The solver runs synchronously within fixed input limits; cancellation is checked before solving and before release. This package does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/relational_proof.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/relational-proof.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/relational_proof.fungi.mutations.json`.
