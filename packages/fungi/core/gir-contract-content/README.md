# @galerina/gir-contract-content

Full direct and inherited contract content for the Galerina compiler's GIR. `packages/fungi/core/core-compiler/host/gir.mjs` records this content in each flow's `contractContent` field when the flow declares a contract. The existing `contract` summary flags are unchanged.

The content preserves the compiler's parsed contract nodes, including `conformsTo` bindings and `typeStructure` fields, and resolves inherited contract sets in reference order. Only source locations on syntax nodes are omitted. Object keys are sorted, and the result is frozen. Content is bounded per flow to 4,096 values, a depth of 64, and 65,536 characters; a flow may reference at most 64 contract sets. Unsupported or unsafe content is refused, and the compiler pipeline withholds GIR and WASM.

`packages/fungi/core/core-compiler/host/gir-v2.mjs` checks that upgrading to GIR v2 preserves this content. The canonical GIR v2 hash covers it, and downgrading retains it. Older GIR without this field can still be upgraded, but verification reports its missing content as unknown.

`verifyGirV2ContractContent({ program, flowNode, gir })` checks one flow's full content and summary flags in GIR v2 against the compiler syntax tree. `packages/fungi/core/gir-kernel-extract/host/compiler.mjs` uses this check before extracting a kernel. `+1` means verified, `0` means UNKNOWN and withholds the result, and `-1` means DENY. Every enforcement exit other than `+1` is `-1`.

The policy in `src/gir_contract_content.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM before using the policy. This package preserves the parser's representation; it does not authenticate the compiler or authorize execution or deployment.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/gir_contract_content.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/gir-contract-content.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/gir_contract_content.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
