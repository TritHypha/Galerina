# @galerina/solver-recovery

RD-3999 FrontierOR solver input isolation and interrupted checkpoint recovery.
The decisions are in `src/solver_recovery.fungi`, compiled to zero-import WASM.
K3 values are `+1` verified proceed, `0` UNKNOWN withhold, and `-1` DENY.
Every enforcement exit other than `+1` returns `-1`.

## Behaviour

- Solver input may contain only the current problem or a verified checkpoint from the same run. Archived answers are denied as solver input.
- Archived answers are loaded only for diagnosis after the run is closed and the worker has stopped. Diagnosis does not change the recovered result.
- The supervisor checks checkpoint framing, run and problem binding, feasibility, objective value, and sequence before admitting a checkpoint. A refused checkpoint leaves the previous incumbent unchanged.
- Verification and admission must finish strictly before the deadline. After interruption or the deadline, recovery can release a checkpoint that was admitted earlier.
- Authorization is requested again for every operation. Each operation also reloads and checks the pinned policy artifacts.

## Use

```js
import { runSolverProcess } from "./host/index.mjs";

const result = await runSolverProcess({
  problem: { costs: [9, 2, 7, 1], requiredCount: 2 },
  deadlineMs: 10000,
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

The bounded problem selects exactly `requiredCount` distinct indices from 1 to 64 nonnegative integer costs and minimizes their sum. `runSolverProcess` starts `host/worker.mjs` in a separate process, removes its temporary directory, and returns a feasible solution. An optional absolute `workerPath` selects another trusted worker module. That worker receives a `start` IPC message, writes a frame produced by `encodeSolverCheckpoint` to `checkpointFile`, and sends `{ type: "checkpoint" }`. The supervisor replies with `{ type: "ack" }`.

`createSolverSession` exposes the same decisions for a trusted supervisor: `solverInput`, `acceptCheckpoint`, `close`, `recover`, and `diagnoseArchive`. The supervisor must call `close` only after confirming that its worker stopped.

## Limits

This is bounded engineering evidence. Provenance labels come from the trusted caller; the module cannot detect archived data disguised as current problem data. The worker process is not an operating-system sandbox. The checkpoint digest detects damage and does not authenticate the worker. Checkpoints are held by the supervisor only for the current run. A recovered solution is feasible, not proven optimal. This package does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/solver_recovery.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/solver-recovery.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/solver_recovery.fungi.mutations.json`.
