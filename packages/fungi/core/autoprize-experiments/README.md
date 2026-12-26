# @galerina/autoprize-experiments

RD-3998 AutoPrize rounding-witness regression and isolated paired experiments.
The arithmetic witness and the decisions are in `src/autoprize_experiments.fungi`,
compiled to zero-import WASM. K3 values are `+1` verified proceed, `0` UNKNOWN
withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`.

## Behaviour

- The retained witness uses A = [[1, 1], [v, 1]] and B = [[1, -1], [-1, 1]].
  For v = 1, Winograd multiplication and direct multiplication both return zero.
  For v = 2^-24, direct multiplication returns [v - 1, 1 - v] in the bottom row,
  while binary32 Winograd multiplication returns [-1, 1]. The difference is
  2^-24. This is a rounding witness, not a universal accuracy proof.
- Four separate experiments change layout, alignment, scratch padding or
  look-ahead. Alignment is compared only between packed variants. Its offsets
  are relative to the start of the allocated JavaScript buffer; physical cache-line
  alignment is not measured.
- The look-ahead experiment performs a bounded software read of the next panel.
  JavaScript does not expose a hardware prefetch instruction here.
- Each experiment has an initial stage and a fresh confirmation stage. Each stage
  runs 16 pairs, alternating baseline-first and candidate-first order, across
  positive and signed inputs at sizes 8 and 16. Packing time is included.
- A stage passes only with zero accuracy failures, at least 1% lower elapsed time
  and thread CPU time, and a strict majority of settings improving on both clocks.
  A zero CPU-time reading is UNKNOWN.
- Authorization is requested again for every experiment and before releasing
  results. The host reloads and checks the pinned policy artifacts.

The package always retains the baseline default. A positive result only permits
owner review. Full promotion remains UNKNOWN because the local runs share one
process and do not use the competition's C compiler or judge environment.

## Use

```js
import { checkRoundingWitness, runAutoPrizeExperiments } from "./host/index.mjs";

const authorize = () => 1; // Replace with the caller's fresh authorization check.
const witness = checkRoundingWitness({ authorize });
const review = runAutoPrizeExperiments({ authorize, repetitions: 20 });
```

`evaluateExperimentEvidence` evaluates supplied measurements for diagnosis.
It rejects duplicate run identifiers within that evaluation, but supplied
measurements are not authenticated and do not grant authority.

## Limits

This is bounded synthetic engineering evidence. The live harness measures small
JavaScript matrix multiplications. Windows may report zero thread CPU time for
short measurements, in which case the review withholds. No performance,
hardware-specific or production claim is made. This package does not authorize
deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/autoprize_experiments.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/autoprize-experiments.test.mjs
node host/run.mjs
```

The build script compiles twice and compares the results with the committed
artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update
the pins in `host/index.mjs` if they change. The tests include the passive
mutation catalogue in `src/autoprize_experiments.fungi.mutations.json`.
