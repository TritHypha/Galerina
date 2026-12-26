# @galerina/response-denial

Verified enforcement of `contract.response.denies` and `contract.response.exposes` for the native compiler. `packages/fungi/core/core-compiler/host/pipeline.mjs` and `packages/fungi/core/core-compiler/host/gir.mjs` run this check before producing GIR or WASM.

The analysis follows returned values through local bindings, assignments, records, record updates, lists, conditional branches, matches, loops and local helper flows, including `step` calls. Denied data remains denied when a helper returns it or when it is stored under a different record field name. Recursive, ambiguous or unverifiable helper calls are refused. It also checks response objects constructed outside a return statement. A denied field produces `FUNGI-GOV-003` (`PROTECTED_DATA_IN_RESPONSE`). If a flow with denied fields cannot be verified, the same diagnostic is reported as `RESPONSE_DENIAL_UNVERIFIED`. Both cases withhold GIR and WASM.

Scalar values, allowed field projections and explicit records of allowed fields remain valid. If an external call receives denied data, every projection of its result is also denied. If it receives a whole input object or an unknown value, projections of its result are withheld. `toString()` and `length()` are allowed only for safe scalar values and allowed field projections; converting a whole object is withheld.

Remaining limits: the analysis starts from field names. An allowed field projected from an external object is treated as safe when that object was not derived from denied or unverified input. External results can be passed to further external calls, and method or module calls are treated as external. The allowlist checks the names of output fields; it does not require the source of a renamed value to have the same name. The documented `redact()` and `seal()` functions discharge denied data unless they are shadowed by another declaration. Flows without denied response fields or exposed-field restrictions are not changed.

When a flow declares `contract.response.exposes`, including an empty `exposes {}`, it must return an explicit record whose fields are listed there. This applies whether or not the flow also declares `denies`. The same data-flow analysis follows aliases, helpers, branches and record updates. A listed field also permits nested fields beneath it. If only a dotted path such as `profile.name` is listed, `profile` must be an explicit record containing only permitted fields. An unlisted field is denied even if its value is redacted, and denial rules still take precedence. Returning a bare value or an opaque object is withheld. Flows that declare neither restriction are not changed.

The policy in `src/response_denial.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM whenever a checked program contains denied response fields.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/response_denial.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/response-denial.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/response_denial.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
