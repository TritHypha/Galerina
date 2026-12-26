# @galerina/linear-proof

Bounded general linear integer constraint solving with an independent certificate checker. This package addresses part of the high-priority relational solver work in the Rattle-derived compiler section of Galerina's roadmap. The solver in `host/solver.mjs` is untrusted. The checker in `src/linear_proof.fungi` compiles to zero-import WASM and verifies each certificate against the caller's problem.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem and certificates

A problem has `variables` (1 to 8), `constraints` (up to 16), and one `goal`. Each constraint and the goal have the form `{ coeffs, relation, bound }`. `coeffs` contains one integer from -32 to 32 per variable. `relation` is `lt`, `le`, `gt`, `ge`, or `eq`, and `bound` is an integer from -1000 to 1000.

The checker normalizes every relation to `sum(coeffs[i] * x[i]) <= bound`. Strict inequalities are tightened by one, and an equality becomes two inequalities. Normalized constraints retain the order of the supplied constraints.

- An `entailment` or `inconsistent` certificate contains up to 16 derivation `steps` and a list of `conclusions`. Each step adds nonnegative integer multiples of existing constraints and divides the result by a positive integer. Every coefficient must divide exactly. The upper bound is rounded down, which is valid because all variables are integers. A step may refer only to original constraints or earlier steps.
- An `entailment` certificate must establish every normalized direction of the goal.
- An `inconsistent` certificate must establish that zero is at most a negative constant.
- A `counterexample` certificate gives an integer assignment from -1000 to 1000 that satisfies every constraint and violates the goal.

Each step contains `terms`, `divisor`, `coeffs`, `bound`, and `remainder`. Each term is `{ index, multiplier }`, with a multiplier from 1 to 16. Term indices must be strictly increasing, and a step has at most 16 terms. Derived constraints follow the normalized original constraints. Derived coefficients are limited to -512 through 512, derived bounds to -10000 through 10000, and divisors to 1 through 32.

Each certificate carries a SHA-256 binding to the complete problem. The binding detects a mismatch; it does not authenticate the solver.

Only a verified entailment returns `+1`. A verified counterexample or verified inconsistent assumptions returns `-1` with a distinct reason. An entailment establishes logical implication; it does not separately establish that the assumptions are satisfiable.

## Use

```js
import { proveLinearProblem } from "./host/index.mjs";

const result = proveLinearProblem({
  problem: {
    variables: 2,
    constraints: [
      { coeffs: [2, 1], relation: "le", bound: 5 },
      { coeffs: [1, 2], relation: "le", bound: 4 },
    ],
    goal: { coeffs: [3, 3], relation: "le", bound: 9 },
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyLinearCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `proveLinearProblem` also accepts an optional `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

## Limits

This is bounded synthetic engineering evidence. The package is not wired into the compiler pipeline and never removes runtime checks. The solver is incomplete: if its bounded search finds no certificate, the result is UNKNOWN. The solver runs synchronously within fixed input limits; cancellation is checked before solving and before release. This package does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/linear_proof.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/linear-proof.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/linear_proof.fungi.mutations.json`.
