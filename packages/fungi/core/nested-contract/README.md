# @galerina/nested-contract

Verified parsing of model `constraints` blocks and generic nested contract blocks for `packages/fungi/core/core-compiler/host/parser.mjs`.

- `constraints { active_only, approved_models_only }` is accepted only inside `model`. Its entries are bare names separated by whitespace, newlines, semicolons or commas. Each name is stored as an identifier node.
- Generic nested blocks, such as `errors { expose { ApiError.NotFound } }`, `request { body { email: unsafe String } }` and `timeouts { network { timeout 3 seconds } }`, contain identifier-led declarations. Each declaration is stored as `decl:` followed by its tokens joined with spaces. Deeper named blocks remain part of that declaration.
- Typed fields may use generic types such as `tags: List<String>`. Empty braced blocks remain valid.

GIR v1 and v2 carry the preserved content in `flow.contractContent`, including content inherited through contract sets. Each block is limited to 2,048 tokens and 16,384 characters, each word or number to 256 characters, and nested delimiters to 16 levels. Generic types are limited to 8 levels.

Unrecognized or malformed content produces `FUNGI-CONTRACT-025`, and the compiler withholds GIR and WASM. Direct GIR emission and verification of stored contract content also refuse the failure marker. Contract sets continue to accept only rules, events, audit and types sections. Kernel extraction continues to admit only contracts containing exactly an intent and empty effects. These declarations grant no effects or authority.

The policy in `src/nested_contract.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first needs the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/nested_contract.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/nested-contract.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/nested_contract.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
