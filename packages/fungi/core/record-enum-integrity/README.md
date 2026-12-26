# @galerina/record-enum-integrity

Verified checks for standalone `record Name { ... }` and `enum Name { ... }` declarations in `packages/fungi/core/core-compiler/host/parser.mjs`.

- Records require unique fields, each with a complete type. A record may contain at most 64 fields, and `readonly` fields retain that modifier.
- Enums require unique variants.
- Module-level records and enums are stored with type aliases, in source order, in the optional `typeDeclarations` field of GIR v1 and v2. Validation, upgrade and downgrade check this content.
- Malformed content produces `FUNGI-CONTRACT-032`. A known generic type with the wrong number of arguments produces `FUNGI-TYPE-009`. Both diagnostics withhold GIR and WASM.

The policy in `src/record_enum_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

~~`text
node ../../../../galerina.mjs check src/record_enum_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/record-enum-integrity.test.mjs
`~`

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/record_enum_integrity.fungi.mutations.json`. `.gitattributes~ preserves LF line endings.
