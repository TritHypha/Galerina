# @galerina/contract-subblock-integrity

Verified checks for `parseContractSubBlock` in `packages/fungi/core/core-compiler/host/parser.mjs`.

- Every recognized contract section must be enclosed in braces.
- `accepts`, `uses`, `reads` and `emits` require exactly one name. Another recognized directive may follow on the same line, as in `request { accepts json requires body }`.
- Effect paths must be complete. A wildcard may only end an effect path.
- A generic or `limits` declaration that ends in a nested block cannot have additional content on the same line.

Valid declarations retain their existing representation in GIR v1 and v2. Malformed content produces `FUNGI-CONTRACT-030`, and the compiler withholds GIR and WASM. Direct GIR emission, GIR v2 upgrade and verification also refuse the failure marker.

The policy in `src/contract_subblock_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first loads the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/contract_subblock_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/contract-subblock-integrity.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/contract_subblock_integrity.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
