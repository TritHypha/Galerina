# @galerina/mutation-testing

Zero-trust automated mutation-testing module for Galerina core `.fungi` packages and user `.fungi` applications (`docs/TODO.md`, owner `t1352u`).

## Zero-Trust Properties

- **Isolated temp-dir recompilation:** Every baseline and mutant is copied to a fresh OS temp directory and compiled from `.fungi` to zero-import `.wasm` via `galerina.mjs build`; working trees are never modified.
- **Fail-closed classification (strictly tighter than Stryker):** Compile errors, timeouts, runtime traps, signature drift, and unexpected diffs classify as `UNRESOLVED` (`0`), **never** as `KILLED` (`+1`), and remain in the behavioral score denominator.
- **Behavioral kills only:** SHA-256 manifest or byte-identity pin-only failures without an observed behavioral difference are rejected (`SURVIVED_PIN_ONLY_REJECTED`, `-1`).
- **Separate behavioral vs equivalent reporting:** Declared equivalent mutants are verified and reported in their own bucket and never inflate behavioral kill counts; survival alone never establishes equivalence.
- **Six-class per-claim catalogue:** Covers `GUARD_DROP_OR_WIDEN`, `BOUNDARY_OFF_BY_ONE`, `DENY_OVER_UNKNOWN_DOMINANCE`, `OUT_OF_DOMAIN_AND_WIRE_MINUS_128`, `CANCEL_WORKER_WITHHOLDING`, and `AND_TO_OR_SWAP`.
- **Source restore & re-hash receipt:** Every run computes and verifies `preSha256 === postSha256` after temp-dir cleanup through `sourceRestoreIntegrityK3`.

## Scripts

- `npm run build:wasm` — compile `src/observations.fungi` and `src/mutation_policy.fungi` to zero-import WASM + manifest.
- `npm run verify:wasm` — byte-identical WASM + WAT + manifest verification.
- `npm test` — run policy, live `memory_envelope.fungi` 6-class catalogue, user `.fungi` app, and self-mutation (`M1`–`M6`) suites.

## RD-3981 Deterministic Property-Based Testing

- `src/property-testing.fungi` - pure zero-import K3 policy: run-budget/seed validation, deny-dominant per-case fold, property verdict, shrink-step acceptance, seed replay receipt, and the combined property + mutation quality gate.
- `wasm/property_testing.wasm` - zero-import WASM, built and verified by `wasm/build-property-testing.mjs` against `wasm/property-testing-manifest.json`; size and SHA-256 are pinned in the host runner.
- `host/property-testing.mjs` (export `./property-testing`) - deterministic SplitMix32/Mulberry32 generators (no `Math.random()`), deterministic shrinking gated by the WASM shrink-acceptance flow, reproducible seed replay receipts, and live cross-slice K3 properties over the pinned Slices 1-4 WASM artifacts, paired with mutation kills.
- `npm run build:property-wasm` / `npm run verify:property-wasm` - write / byte-identically verify `property_testing.wasm`.
- `npm test` - runs `tests/mutation-testing.test.mjs` and `tests/property-testing.test.mjs` sequentially.

## Passive mutation testing with normal test commands

The passive runner is shared by Galerina project modules and user applications.
It supports standalone pure `.fungi` modules whose tested flows take and return
`Int` or `Bool` values. Use `0` and `1` for Boolean values in JSON.

### Defaults

| Command | Default | Override |
|---|---|---|
| Root `npm test` (full Galerina run) | Runs the bounded project catalogue in `passive-project.json` after the package tests pass | `npm test -- --no-mutations` disables this passive phase |
| Root `npm run test:core` or named package run | Does not run the project catalogue | `--mutations` enables it, for example `npm run test:core -- --mutations` |
| Root test runner with a root-level `galerina.mutations.json` | Also runs that configuration automatically, including in an external `--root` workspace | `--no-mutations` disables it |
| `node galerina.mjs test [file.fungi \| directory]` | Runs behavioural tests and mutation testing | `--no-mutations` runs only the behavioural baseline tests |

`--list` only lists packages and does not run mutations. The root runner's
pre-existing fixed mutation review is unchanged by these options.
The test framework's `runUnit()` delegates to the root runner and accepts
`mutations: true` or `mutations: false` to forward the same choice.

For a user file `app.fungi`, the CLI first looks for `app.fungi.mutations.json`
beside it, then for `galerina.mutations.json` in the same directory. It selects
only targets referring to that file. A directory uses its
`galerina.mutations.json`; the Galerina root also runs the built-in project
catalogue. `--mutation-config <relative.json>` selects another configuration
relative to the directory containing the selected file, or to the selected
directory. A missing configuration or failed baseline cannot pass.

### Configuration

```json
{
  "schema": "galerina.passive-mutations.v1",
  "timeoutMs": 15000,
  "targets": [
    {
      "id": "app",
      "source": "app.fungi",
      "tests": [
        { "flow": "admit", "args": [1], "expected": 1 },
        { "flow": "admit", "args": [0], "expected": -1 }
      ],
      "generate": { "limit": 12 }
    }
  ]
}
```

Paths are relative to the configuration directory and use forward slashes.
If neither `mutants` nor `generate` is present, the runner generates up to
12 mutants. Explicit mutants have `id`, `claim`, `faultClass`, `kind`
(`behavioral` or `equivalent`), `find`, and `replace`. An equivalent mutant
also requires a `reason`. Set `requireAllClasses: true` to require a
behavioural mutant from each of the six fault classes. See
`passive-project.json` for a complete explicit catalogue.

The six classes are dropped or widened guards, boundary off-by-one,
DENY-over-UNKNOWN dominance, out-of-domain and wire `-128` admission,
cancel/worker withholding, and AND-to-OR swaps.

### Execution and results

Each baseline and each mutant is compiled from `.fungi` into zero-import WASM
in its own temporary directory, which is removed in `finally`. Source and
configuration SHA-256 digests are checked before and after execution. The runner
never restores files by overwriting them; a detected change fails the run.

Only failed behavioural assertions count as kills. Compile errors, timeouts,
crashes, runtime traps, cancellation, signature changes, and unknown results are
`UNRESOLVED`. Explicitly declared equivalent mutants are reported separately.
An equivalent result means only that the supplied tests observed no difference;
it is not a general proof of equivalence.

The verdict gate is `src/passive-mutation-gate.fungi`. Build it with
`npm run build:passive-wasm` and verify it with `npm run verify:passive-wasm`
from this package. `passive-self.json` contains its targeted mutant catalogue.
Run `npm run test:passive` for integration tests and
`npm run test:passive-host-mutations` for targeted host-runner mutations.
