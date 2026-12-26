# @galerina/export-fingerprint

Verified export fingerprints for incremental downstream builds. This package addresses part of the medium-priority incremental-build work in the Rattle-derived compiler section of Galerina's roadmap. The generator in `host/solver.mjs` is untrusted. The checker in `src/export_fingerprint.fungi` compiles to zero-import WASM and independently verifies the proposed rebuild plan.

K3 values are `+1` verified, `0` UNKNOWN withhold, and `-1` DENY. Every enforcement exit other than `+1` returns `-1`. Every result retains the runtime guard.

## Problem model

A problem contains `previous`, `current` and `consumers`.

- Both snapshots describe the same module and contain `module`, `compiler` (a lowercase SHA-256 digest), `policyVersion` (a positive integer), `checked` and `flows`.
- `checked` is `+1` when the trusted caller has checked that module, `0` when checking is unknown, and `-1` when checking failed. A failed check denies the request.
- Each snapshot contains 1 to 16 uniquely named flows. Each flow has `name`, `visibility` (`exported` or `private`), ordered `params`, `returns`, `effects`, `contract`, `inlining`, `pure`, `body` and `calls`.
- Types are `Int`, `Bool`, `Trit` and `Verdict`. Calls name flows in the same module. Cycles are supported.
- `inlining` is `+1` for an inlineable pure flow, `-1` for a non-inline flow and `0` when inlining is unknown. Declared inlining requires `pure` to be `+1`. A flow with `pure` equal to `+1` must have no effects.
- `consumers` contains 1 to 16 downstream consumers. Each has `name`, 1 to 8 exported `imports`, cached `artifact` text, its SHA-256 `artifactDigest`, and the `fingerprint` recorded when that artifact was built.

## Fingerprints and certificates

Each consumer fingerprint is a SHA-256 digest of a domain-separated canonical encoding containing the module name, compiler digest, policy version and the interfaces of its imported flows. An interface contains the flow name, visibility, ordered parameters, return type, effects, contract, inlining declaration and purity.

For an exported non-inline flow, the body and its calls are omitted. For an inlineable flow, or a flow whose inlining is unknown, the body and calls are included and the checker follows those calls. A reached private flow also contributes its body and calls. A reached exported non-inline flow contributes only its interface. Declaration, effect, call and import order do not affect the fingerprint.

The certificate is bound to the complete problem and lists, for every consumer, the previous and current included flows, both fingerprints and the proposed action. The checker independently derives these values. It also requires each cached artifact to match its recorded digest and each consumer's recorded fingerprint to match the previous snapshot.

A consumer may `skip` only when both snapshots were checked, the compiler and policy version are unchanged, every imported flow remains exported, and its fingerprints are identical. Otherwise the consumer must `rebuild`. The changed module itself still needs to be rebuilt and checked; this plan concerns only its downstream consumers.

If no consumer can skip, or either snapshot's checking evidence is unknown, the result is UNKNOWN with exit `-1` and an advisory report. Invalid input, tampered cached artifacts, invalid certificates, missing authorization and cancellation release no report.

The host computes SHA-256 and is part of the trusted boundary. Digests detect mismatches; they do not authenticate the caller or the generator. The caller is responsible for supplying complete, accurate flow metadata and trusted previous snapshots. This package does not parse `.fungi` modules, install cached artifacts or change the compiler pipeline.

## Use

```js
import { checkExportFingerprint } from "./host/index.mjs";

const result = checkExportFingerprint({
  problem,
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
```

`fingerprintConsumer(snapshot, imports)` in `host/solver.mjs` computes the fingerprint that a caller records when building a consumer. Its output is not trusted by the checker. See `tests/export-fingerprint.test.mjs` for complete input examples.

`verifyExportFingerprintCertificate({ problem, certificate, authorize })` checks a supplied certificate. Both checking functions accept an optional `AbortSignal` as `signal`. `checkExportFingerprint` also accepts an optional synchronous `solve(problem, binding)` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

Run the local read-only command from this package directory:

```text
node host/cli.mjs <problem.json>
```

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/export_fingerprint.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/export-fingerprint.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/export_fingerprint.fungi.mutations.json`.
