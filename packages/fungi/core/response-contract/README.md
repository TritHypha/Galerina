# @galerina/response-contract

Verified parsing of response and error contract declarations for `packages/fungi/core/core-compiler/host/parser.mjs`.

- `returns TypeName` and `returns { TypeName, ... }` are accepted in `response` and `errors` sections.
- `exposes { field ... }` and `denies { field ... }` are accepted in `response` sections.
- Entries are identifiers or dotted paths, separated by whitespace, newlines, semicolons or commas.

The existing AST representation is retained: each entry is stored as `returns:`, `exposes:` or `denies:` followed by its full name. GIR v1 and v2 carry these entries in `flow.contractContent`, preserving which fields may be exposed and which must be denied. A field cannot be both exposed and denied, including overlapping dotted paths. Each declaration is limited to 1,024 tokens and 8,192 characters, and each word to 256 characters.

Unsupported, malformed or conflicting content produces `FUNGI-CONTRACT-024`, and the compiler pipeline withholds GIR and WASM. An empty inline return declaration is `0` (UNKNOWN); malformed declarations are `-1` (DENY). Empty braced blocks remain valid. Contract sets continue to refuse `response` and `errors` sections, and kernel extraction continues to refuse contracts containing these sections. These declarations grant no effects or authority.

The policy in `src/response_contract.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first needs the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/response_contract.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/response-contract.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/response_contract.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
