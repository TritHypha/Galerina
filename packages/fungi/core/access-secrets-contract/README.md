# @galerina/access-secrets-contract

Verified parsing of `access` and `secrets` blocks for `packages/fungi/core/core-compiler/host/parser.mjs`.

- `access` accepts `purpose`, `allow`, `deny`, `require` and `grant`.
- `secrets` accepts `credential <name> { ... }`, `rotation { ... }` and `bind "<name>"`.
- A credential requires `provider` and may declare `path`, `id`, `arn` and `region`.
- A rotation may declare `interval`, `strategy`, `trigger` and `on_rotation_fault`.

Existing AST representations are retained. The previously discarded credential fields `id`, `arn` and `region`, rotation fields `strategy` and `trigger`, and secret `bind` declarations are now preserved. GIR v1 and v2 carry blocks inside a contract in `flow.contractContent`. An `access` block between a contract and the flow body is carried in `flow.access`.

Unrecognized, duplicate or malformed content produces `FUNGI-CONTRACT-027`, and the compiler withholds GIR and WASM. Direct GIR emission and verification of stored contract content also refuse the failure marker. Each block is limited to 2,048 tokens and 16,384 characters. These declarations do not add effects. Kernel extraction continues to refuse flows containing these blocks.

The policy in `src/access_secrets_contract.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when a reader first needs the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/access_secrets_contract.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/access-secrets-contract.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/access_secrets_contract.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
