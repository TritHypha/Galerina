# @galerina/api-declaration-integrity

Verified checks for `parseGenericBlock` in `packages/fungi/core/core-compiler/host/parser.mjs`.

- An API declaration uses `api Name { ... }` and contains HTTP routes with documented entries.
- API declarations are stored in the optional `apiDeclarations` field of GIR v1 and v2. Validation, upgrade and downgrade recheck this content.
- Unrecognized or malformed API content produces `FUNGI-CONTRACT-033`.
- Inert `governance` blocks remain refused with `FUNGI-SYNTAX-013`.
- Both refusals withhold GIR and WASM.

The policy in `src/api_declaration_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

~~`text
node ../../../../galerina.mjs check src/api_declaration_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/api-declaration-integrity.test.mjs
`~`

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/api_declaration_integrity.fungi.mutations.json`. `.gitattributes~ preserves LF line endings.
