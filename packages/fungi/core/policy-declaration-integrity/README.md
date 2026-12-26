# @galerina/policy-declaration-integrity

Verified checks for the deprecated `policy` declaration parsed by `parsePolicyBlock` in `packages/fungi/core/core-compiler/host/parser.mjs`.

- Module-level and inline flow policies retain their documented content in GIR v1 and v2: module-level policies in `policyDeclarations`, and inline policies in the owning flow's `policies`.
- Supported clauses are `purpose`, `lawfulBasis`, `retentionDays`, `allow`, `deny`, `require`, `parent_policy`, `permitted_effects`, `permitted_capabilities`, `enforced_limits` and `emergency`.
- Unrecognized, duplicate singular, or malformed content produces `FUNGI-CONTRACT-034` and withholds GIR and WASM.
- Validation, upgrade and downgrade recheck stored policy content.
- Preserving a policy in GIR does not add runtime enforcement. The inline form remains a deprecated alias for `access {}`; use a top-level `guard Name { ... }` for a domain ceiling.

The policy in `src/policy_declaration_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/policy_declaration_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/policy-declaration-integrity.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/policy_declaration_integrity.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
