# @galerina/contract-requirements

Verified normalization of contract requirements for `packages/fungi/core/core-compiler/host/parser.mjs`. The parser uses this package for requirements in contract sections, inherited contract sets and nested request `params` blocks.

`require audit.write` is stored as `require:audit.write`. Whitespace-separated words retain their existing dot-separated representation, and repeated `require` clauses on one line retain the `.require.` separator. Each requirement line is limited to 256 tokens and 1,024 normalized characters.

Empty requirements return `0` (UNKNOWN). Malformed requirements return `-1` (DENY). Only `+1` returns a normalized value. The parser reports `FUNGI-CONTRACT-022` for a refused requirement, and the compiler pipeline withholds GIR and WASM. Requirements do not grant effects or authority.

The policy in `src/contract_requirements.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a parser first reads a requirement.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/contract_requirements.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/contract-requirements.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/contract_requirements.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
