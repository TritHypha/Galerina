# @galerina/response-denial

Verified enforcement of `contract.response.denies` for the native compiler. `packages/fungi/core/core-compiler/host/pipeline.mjs` and `packages/fungi/core/core-compiler/host/gir.mjs` run this check before producing GIR or WASM.

The analysis follows returned values through local bindings, assignments, records, lists, conditional branches, matches and loops. It also checks response objects constructed outside a return statement. A denied field produces `FUNGI-GOV-003` (`PROTECTED_DATA_IN_RESPONSE`). If a flow with denied fields cannot be verified, the same diagnostic is reported as `RESPONSE_DENIAL_UNVERIFIED`. Both cases withhold GIR and WASM.

Scalar values, allowed field projections and explicit records of allowed fields remain valid. The documented `redact()` and `seal()` functions discharge denied data unless they are shadowed by another declaration. Flows without denied response fields are not changed.

The policy in `src/response_denial.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM whenever a checked program contains denied response fields.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/response_denial.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/response-denial.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/response_denial.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
