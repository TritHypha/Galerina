# @galerina/gir-kernel-extract

Verified extraction of parallel kernels from the Galerina compiler into language-neutral GIR v2. The package compiles the supplied `.fungi` source itself. It derives purity and data-protection evidence from the compiler's GIR and reads the selected flow body from the syntax tree of the same compilation, because the compiler's GIR contains flow metadata but not executable bodies.

The generator in `host/solver.mjs` is untrusted. The checker in `src/gir_kernel_extract.fungi` compiles to zero-import WASM. Together with `host/verify.mjs`, it verifies that the certificate corresponds to the compiler output and that every instruction has valid types, initialized operands and only forward control transfers.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Supported flows

- The selected flow and every flow it calls must be pure, declare and observe no effects, and have no protected data. Contracts may contain only `intent` and an empty `effects` block. The compiler records `privacy { secret }` as `contract.hasPrivacy` in GIR. The checker also inspects the syntax tree and denies any contract containing entries other than `intent` and an empty `effects` block.
- The selected flow takes 1 to 4 `Int` parameters and returns `Int`.
- Supported bodies contain immutable `let` bindings, decimal integer constants, addition, subtraction, multiplication, negation, comparisons, terminating `if` and `match` branches, and calls to other supported pure flows.
- A kernel contains at most 256 instructions and processes 1 to 2097152 lanes. Recursion is denied. Unsupported constructs return UNKNOWN.
- A straight-line kernel, or a recognized composition of K3 helpers, is tagged `lockstep-pure` when its buffers fit within `byteBudget`. Other verified kernels are tagged `scalar` and return UNKNOWN with an advisory report.

## Use

```js
import {
  checkGirKernelExtract,
  verifyGirKernelExtractCertificate,
  executeGirKernelExtract,
  lowerGirKernelToWgsl,
} from "./host/index.mjs";

const source = [
  "@version 1",
  "",
  "pure flow kernel(left: Int) -> Int",
  "contract {",
  "  intent { \"Compute a value.\" }",
  "  effects {}",
  "}",
  "{",
  "  return left + 1",
  "}",
  "",
].join("\n");

const problem = {
  source,
  flow: "kernel",
  length: 3,
  storage: "transient",
  publicData: 1,
  generation: 1,
  currentGeneration: 1,
  byteBudget: 81920,
};
const authorize = () => 1; // Replace with the caller's fresh authorization check.
const result = await checkGirKernelExtract({ problem, authorize });

// Remove the advisory field to obtain the certificate.
const { advisory, ...certificate } = result.report;
await verifyGirKernelExtractCertificate({ problem, certificate, authorize });
await executeGirKernelExtract({ problem, certificate, inputs: [[1, 2, 3]], authorize });
```

The source must use LF line endings, contain no byte order mark and be at most 65536 bytes. `storage` must be `"transient"` and `publicData` must be `+1`; the caller remains responsible for classifying the input data. `generation` and `currentGeneration` must be equal positive signed 32-bit integers.

`executeGirKernelExtract` executes both `lockstep-pure` and `scalar` kernels on the CPU. It checks every arithmetic operation with the pinned `packages/fungi/core/guard-proof/` module and compares every lane with a direct evaluation of the compiler syntax tree. An overflow denies the whole batch.

`lowerGirKernelToWgsl({ problem, certificate, routing, authorize })` passes a recognized K3 kernel to `packages/fungi/core/wgsl-backend/` with compiler-derived purity evidence. The `routing` fields are those accepted by that backend. The shader additionally rejects input lanes that are not K3 values. The backend retains CPU execution for small workloads, in which case this function returns UNKNOWN.

K3 helpers are recognized by their bodies, not their names:

- Meet: `if left <= right { return left }` followed by `return right`, or the same with `<`.
- Join: the same form with `>=` or `>`.
- Negation: `match value` with `0 => return 0`, `1 => return -1` and `_ => return 1`.

All four functions accept an optional `AbortSignal` as `signal`. `checkGirKernelExtract` also accepts an optional synchronous `solve(context, problem, binding)` function. Authorization is requested at the start and again before release.

`node host/cli.mjs <problem.json>` runs the extraction on a local JSON problem.

## Limits

This is bounded synthetic engineering evidence. The package is an opt-in consumer of the compiler and does not change the default compiler pipeline. It does not dispatch GPU work and is not connected to SLIDE or a WebGPU runtime. The SHA-256 binding detects a mismatch; it does not authenticate the generator. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/gir_kernel_extract.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/gir-kernel-extract.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/gir_kernel_extract.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
