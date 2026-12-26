# @galerina/scalar-replacement

Verified GIR scalar replacement for non-escaping small records. This package addresses part of the medium-priority GIR optimization work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/scalar_replacement.fungi` compiles to zero-import WASM and independently verifies the promotion plan and every lowered instruction.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem contains `inputs`, `localBudget`, `nodes` and `outputs`.

- `inputs` is the number of signed 32-bit scalar inputs, from 0 to 8.
- `localBudget` is the number of available scalar locals, from 0 to 32.
- `nodes` contains 1 to 32 instructions. Each instruction may refer only to earlier instructions.
- `outputs` contains 1 to 16 references to scalar instructions.

| Operation | Fields | Meaning |
| --- | --- | --- |
| `input` | `index` | Read a scalar input. |
| `const` | `value` | Define a signed 32-bit scalar constant. |
| `record` | `fields`, `promotion` | Allocate a record of 1 to 8 scalar fields. |
| `alias` | `ref` | Create an alias of a record. |
| `get` | `ref`, `field` | Read a record field. |
| `set` | `ref`, `field`, `value` | Write a record field, visible through every alias. |
| `add` | `left`, `right` | Add two scalars with a retained overflow check. |
| `escape` | `ref` | Expose the whole record. |
| `guard` | `ref`, `lower`, `upper` | Check a scalar against an inclusive interval. |
| `release` | `ref` | Release a record; any later access is denied. |

A record's `promotion` field is `+1` when promotion is permitted, `0` when that evidence is unknown, and `-1` when promotion is forbidden, for example for a secret record.

## Certificates and lowering

The checker considers records in allocation order. A record is promoted only when it never escapes through itself or an alias, its promotion evidence is `+1`, it has at most 4 fields, and its fields fit in the remaining local budget. Promoted records receive distinct, contiguous locals. All other records remain on the heap. A later, smaller record may still use a budget that was insufficient for an earlier record.

The certificate carries a SHA-256 binding to the complete problem, one plan per record, one lowered instruction per original instruction, and the outputs. The checker verifies each lowered operand and, for every promoted read, the scalar instruction that most recently wrote that field. Guards, checked additions and instruction order are preserved. Releasing a promoted record clears its locals. The binding detects a mismatch; it does not authenticate the generator.

If a valid certificate promotes no record, the result is UNKNOWN with exit `-1` and an advisory report of the retained program. Invalid problems, invalid certificates, missing authorization and cancellation release no report.

## Use

```js
import { checkScalarReplacement } from "./host/index.mjs";

const result = checkScalarReplacement({
  problem: {
    inputs: 1,
    localBudget: 2,
    nodes: [
      { op: "input", index: 0 },
      { op: "const", value: 3 },
      { op: "record", fields: [0, 1], promotion: 1 },
      { op: "get", ref: 2, field: 1 },
    ],
    outputs: [3],
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`verifyScalarReplacementCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both functions accept an optional `AbortSignal` as `signal`. `checkScalarReplacement` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

Run the local read-only command from this package directory:

```text
node host/cli.mjs <problem.json>
```

The command reads a UTF-8 JSON problem of at most 256 KiB and rejects duplicate JSON keys. It exits with 0 only when at least one record is promoted and the lowering is verified, 1 when the check is unknown or denied, and 2 for a usage or input-reading error.

## Limits

This is a standalone checker for bounded, caller-supplied straight-line programs. It is not wired into the compiler pipeline and does not emit executable WASM for the lowered program. Extracting programs from compiler GIR and integrating the lowering remain open.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/scalar_replacement.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/scalar-replacement.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/scalar_replacement.fungi.mutations.json`.
