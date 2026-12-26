# @galerina/contract-section-content

Verified parsing of contract section content for the outer loop of `parseContractSubBlock` in `packages/fungi/core/core-compiler/host/parser.mjs`.

The following forms, documented in `docs/patterns/contracts/`, are preserved:

- `model { reads ["users"] writes [] }` is stored as `reads:list` and `writes:list`, retaining empty lists.
- `events { emits: [OrderPlaced, OrderRejected] }` is stored as individual `emits:` entries.
- `effects { audit { ... } reports { ... } }` retains each configuration field inside `audit:block` or `reports:block`. These configuration blocks do not declare effects.
- Multiline `privacy { fields: [ ... ] }` lists are stored as one declaration.

Existing identifier-led declarations retain their previous parsing. GIR v1 and v2 carry the content in `flow.contractContent`, including content inherited through contract sets. Each captured declaration is limited to 2,048 tokens and 16,384 characters.

Unrecognized or malformed content produces `FUNGI-CONTRACT-026`, and the compiler withholds GIR and WASM. Direct GIR emission and verification of stored contract content also refuse the failure marker. Kernel extraction continues to admit only contracts containing exactly an intent and empty effects.

The policy in `src/contract_section_content.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first needs the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/contract_section_content.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/contract-section-content.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/contract_section_content.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
