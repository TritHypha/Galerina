# @galerina/witness-diagnostics

Prefix-selected flow checks with minimal witness diagnostics. This package addresses part of the medium-priority AI ergonomics work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/witness_diagnostics.fungi` compiles to zero-import WASM and independently verifies the selected scope and every obligation result.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem contains `flows`, with 1 to 16 uniquely named flows.

- `name` is an ASCII identifier of at most 32 characters.
- `depends` lists indices of earlier flows. Forward references, cycles and duplicate dependencies are refused.
- `values` contains up to 16 named signed 32-bit intervals, each with `name`, `lower`, `upper`, `taint` and `capability`. For `taint`, `+1` means the value is clean or validated. For `capability`, `+1` means the required capability is present. Both use `0` for UNKNOWN and `-1` for denial.
- `obligations` contains up to 16 obligations referring to a value index in the same flow:
  - `{ kind: "require", value, lower, upper }`
  - `{ kind: "ensure", value, lower, upper }`
  - `{ kind: "bounds", value, length }`

## Selection and certificates

`only` is a nonempty, case-sensitive flow-name prefix. The checker includes every matching flow and its transitive dependencies. The explicit selector `*` checks all flows. The structure of the complete input is validated, but proof obligations are evaluated only within the selected closure.

The certificate carries a SHA-256 binding to the complete problem and selector, a `scope` entry per flow (`1` included, `2` excluded), and the obligation results for included flows. Excluded flows must have empty result lists. The binding detects a mismatch; it does not authenticate the generator.

An obligation is proven when its entire interval satisfies the requirement and its taint and capability evidence are verified. If no value can satisfy the requirement, or either piece of evidence denies access, the obligation is denied. Otherwise it is UNKNOWN. A selection with no matching flows or no obligations is also UNKNOWN.

For each UNKNOWN obligation, the report lists only the violated bounds and any unknown taint or capability evidence. It suggests `require` or `ensure` stubs only for the missing bounds. Taint and capability evidence must be supplied separately. Reports for UNKNOWN or denied obligations are advisory and still exit with `-1`. Invalid certificates, missing authorization and cancellation release no report.

## Use

```js
import { checkWitnessDiagnostics } from "./host/index.mjs";

const result = checkWitnessDiagnostics({
  problem: {
    flows: [{
      name: "checkIndex",
      depends: [],
      values: [{ name: "index", lower: -2, upper: 8, taint: 1, capability: 1 }],
      obligations: [{ kind: "bounds", value: 0, length: 10 }],
    }],
  },
  only: "check",
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyWitnessCertificate({ problem, only, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `checkWitnessDiagnostics` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

Run the local read-only command from this package directory:

```text
node host/cli.mjs <problem.json> --only <flow-prefix>
```

The command reads a UTF-8 JSON problem of at most 256 KiB and rejects duplicate JSON keys. It exits with 0 only when all selected obligations are verified, 1 when the check is unknown or denied, and 2 for a usage or input-reading error.

## Limits

This is bounded synthetic engineering evidence. The package checks caller-supplied problem descriptions and is not wired into the main compiler CLI. The trusted caller supplies interval, taint and capability evidence. The current compiler parses and type-checks the generated `require` stubs but does not lower `require` statements to WASM; generated `ensure` stubs compile to WASM. A selected check does not verify excluded flows. This package never removes runtime checks and does not authorize deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/witness_diagnostics.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/witness-diagnostics.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/witness_diagnostics.fungi.mutations.json`.
