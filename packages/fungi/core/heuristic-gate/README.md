# @galerina/heuristic-gate

Independent CPU verification of results from untrusted native, SIMD and GPU search and compute heuristics. This package addresses part of the high-priority untrusted-heuristic and verified-gate split in the Rattle-derived compiler section of Galerina's roadmap, and the independent verification portion of the split GPU worker item in the TODO. The checker in `src/heuristic_gate.fungi` compiles to zero-import WASM.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. A refused result contains no output. Every result retains the runtime guard.

## Problems and output

All input values are integers from -1000 to 1000.

- `{ operation: "sort", values }` accepts 1 to 64 values. The heuristic returns indices for a stable ascending sort. The checker verifies that every index occurs once and that adjacent entries are ordered, with equal values retaining their original order.
- `{ operation: "minimum", values }` accepts 1 to 64 values. The heuristic returns a single index, which must identify the first minimum value.
- `{ operation: "matmul", rows, inner, columns, left, right }` accepts row-major matrices with dimensions from 1 to 16. The checker independently computes and compares every cell of the exact integer product.

## Use

```js
import { runHeuristic } from "./host/index.mjs";
import { referenceHeuristic } from "./host/heuristic.mjs";

const result = await runHeuristic({
  problem: { operation: "sort", values: [3, -1, 3] },
  backend: "gpu",
  heuristic: async (problem, challenge) => referenceHeuristic(problem, challenge),
  capability: () => 1, // Replace with a fresh runtime capability check.
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`backend` is selected by the caller and is `reference`, `native`, `simd` or `gpu`. The reference backend uses the deterministic implementation in `host/heuristic.mjs` when no heuristic is supplied. Accelerated backends require both a heuristic and a capability callback. The callback must return `+1` before execution and again before release.

The heuristic receives an immutable snapshot of the problem and a challenge containing the SHA-256 binding of that problem, the selected backend and a fresh random nonce. It returns a bundle, or a native promise of a bundle, with `schema`, `binding`, `nonce`, `backend`, `output` and `checksum`. `createHeuristicBundle(challenge, output)` creates this bundle. The checksum detects changes to the bundle; it does not authenticate the heuristic or establish correctness.

Authorization is requested at the start and again before release. Pinned policy artifacts are reloaded before release, and the captured output is verified again. An optional `AbortSignal` can be supplied as `signal`.

## Limits

This is bounded synthetic engineering evidence. The package is not wired into the compiler pipeline and never removes runtime checks. It does not launch or isolate worker processes, and it does not detect hardware capabilities itself. The caller is responsible for identifying the backend that actually runs. Cancellation stops waiting for a native promise but does not terminate the heuristic, and a synchronous heuristic cannot be interrupted. This package does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/heuristic_gate.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/heuristic-gate.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/heuristic_gate.fungi.mutations.json`.
