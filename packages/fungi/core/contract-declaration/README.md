# @galerina/contract-declaration

Verified parsing of `contract` and `intent` declarations for `packages/fungi/core/core-compiler/host/parser.mjs`.

- A contract requires a body enclosed in braces. Its optional header is `[conforms_to: GuardName]`.
- Only recognized clauses are admitted inside a contract. `use` requires a contract set name.
- An intent contains exactly one non-empty string: `intent { "..." }`, `intent "..."` or `intent = "..."`.
- Comments and the language's newline and semicolon separators remain accepted.

Intent text, conformance bindings and contract set references are preserved in GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-029`, and the compiler withholds GIR and WASM. Direct GIR emission, GIR v2 upgrade and verification also refuse the failure marker.

The policy in `src/contract_declaration.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first loads the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/contract_declaration.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/contract-declaration.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/contract_declaration.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
