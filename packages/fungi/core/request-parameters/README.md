# @galerina/request-parameters

Verified parsing and preservation of request parameters for `packages/fungi/core/core-compiler/host/parser.mjs`. A contract's `request { params { ... } }` block accepts existing `require` clauses and typed declarations such as `id: unsafe String`.

Declarations are separated by newlines, semicolons or commas. Types may be dotted or generic, with at most eight levels of generic nesting. Each declaration is limited to 128 tokens and 1,024 characters. Supported security labels are `safe`, `unsafe`, `tainted`, `protected`, `redacted` and `secret`, including labels on generic arguments.

The parser stores each declaration as a distinct `requestParamDecl` node, so it does not become a flow parameter. GIR v1 and v2 carry these nodes in `flow.contractContent`. `gir-contract-metadata` marks unsafe and tainted parameters as sensitive, and protected, redacted and secret parameters as both sensitive and private. These declarations grant no effects or authority.

Empty declarations return `0` (UNKNOWN). Malformed or duplicate declarations return `-1` (DENY). The parser reports `FUNGI-CONTRACT-023` for refused content, and the compiler pipeline withholds GIR and WASM. Contract sets continue to refuse `request` sections, and kernel extraction continues to refuse flows whose contracts contain request parameters.

The policy in `src/request_parameters.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first needs the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/request_parameters.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/request-parameters.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/request_parameters.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
