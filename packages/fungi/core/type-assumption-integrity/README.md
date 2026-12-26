# @galerina/type-assumption-integrity

Verified checks for `parseTypeDecl` and `parseAssumingDecl` in `packages/fungi/core/core-compiler/host/parser.mjs`.

- A type alias must use `type Name = TypeRef`. Generic arguments must be complete and match the arity of known builtin generics.
- Inline `enum { ... }` and `record { ... }` aliases retain their variants and fields, including `readonly` fields. Records may contain at most 64 fields.
- A known generic type with the wrong number of arguments produces `FUNGI-TYPE-009`, and the declaration is still refused.
- `assuming(flowRef, "claim")` requires a flow name and a nonempty claim. Its optional body contains names and strings.

Module-level type declarations are stored in the optional `typeDeclarations` field of GIR v1 and v2. Contract type declarations and assumptions remain in `flow.contractContent`. Malformed content produces `FUNGI-CONTRACT-031`, and the compiler withholds GIR and WASM. Direct GIR emission and GIR v2 conversion also refuse the failure marker.

The policy in `src/type_assumption_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first loads the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/type_assumption_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/type-assumption-integrity.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/type_assumption_integrity.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
