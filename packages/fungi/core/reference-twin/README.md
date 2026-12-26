# @galerina/reference-twin

Verified differential conformance testing of a candidate program against a readable reference program under one shared contract. This package addresses the reference-twin conformance testing item (P3) in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/reference_twin.fungi` compiles to zero-import WASM and independently verifies each certificate.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem has `reference`, `candidate`, `mode` and `budget`.

- Each program has `contract`, `nodes` and `result`. Both programs must declare exactly the same contract.
- A contract has `inputs`, `require` and `ensure`. `inputs` contains 1 to 4 inclusive intervals of signed 32-bit integers.
- `require` contains 0 to 8 pairs of input indices `[left, right]`. An input vector is admitted only when every left input is less than or equal to its right input. Excluded vectors are recorded and neither program is executed.
- `ensure` is the inclusive interval that every returned value must satisfy.
- Each program contains 1 to 32 nodes. Inputs occupy the first slots, and each node defines the next slot. A node may refer only to an input or an earlier node. `result` selects the slot returned by the program.
- `budget` is the maximum number of cases, from 1 to 256.

Supported nodes are:

- `{ op: "const", value }`
- `{ op, left, right }`, where `op` is `add`, `sub`, `mul`, `min`, `max` or `lt`; `lt` returns 1 when left is less than right and -1 otherwise
- `{ op: "ensure", value, lower, upper }`, requiring an inclusive range
- `{ op: "bounds", value, length }`, requiring an index from 0 to `length - 1`
- `{ op: "select", condition, left, right }`, selecting `left` when the condition is +1 and `right` when it is -1

Every node executes in order, including nodes that do not contribute to the result. Execution stops at the first failure. Addition, subtraction and multiplication retain signed 32-bit overflow guards. A selection condition of 0 ends execution as unknown; any condition other than -1, 0 or +1 ends execution as a denied selection.

## Certificates and coverage

The certificate is bound by SHA-256 to the complete problem. Each case records its inputs and, for both programs, the successfully evaluated node values and the final outcome. The checker verifies every step.

Outcome status codes are:

| Code | Outcome |
| --- | --- |
| 1 | Returned value |
| 2 | Signed 32-bit overflow |
| 3 | Program ensure failure |
| 4 | Bounds failure |
| 5 | Unknown selection |
| 6 | Denied selection |
| 7 | Shared postcondition failure |
| 8 | Excluded by the shared precondition |

Every outcome other than a returned value carries the payload 0. Programs conform when they return the same value or stop with the same failure kind. Internal node positions may differ. A violation of the shared postcondition is denied even if both programs violate it.

In `exhaustive` mode, the checker enumerates the entire Cartesian product in lexicographic order when its size does not exceed `budget`. Otherwise, and always in `sampled` mode, it uses deterministic boundary cases followed by deterministic pseudo-random cases. Sampled agreement returns UNKNOWN. A partial certificate, a domain with no admitted inputs, and a case ending in an unknown selection also return UNKNOWN unless a counterexample is found.

A certificate ends at the first divergence or postcondition violation. A verified counterexample returns DENY with that counterexample in the report. Invalid input, forged certificates, missing authorization and cancellation release no report.

## Use

```js
import { checkReferenceTwin } from "./host/index.mjs";

const contract = { inputs: [[-3, 3]], require: [], ensure: [-100, 100] };
const result = checkReferenceTwin({
  problem: {
    reference: {
      contract,
      nodes: [{ op: "add", left: 0, right: 0 }],
      result: 1,
    },
    candidate: {
      contract,
      nodes: [{ op: "const", value: 2 }, { op: "mul", left: 0, right: 1 }],
      result: 2,
    },
    mode: "exhaustive",
    budget: 256,
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyReferenceTwinCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `checkReferenceTwin` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

`node host/cli.mjs <problem.json>` runs the same check on a local JSON problem.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied straight-line programs and is not wired into the compiler pipeline. Exhaustive verification applies only to the declared finite domain. The SHA-256 binding detects a mismatch; it does not authenticate the generator. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/reference_twin.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/reference-twin.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/reference_twin.fungi.mutations.json`.
