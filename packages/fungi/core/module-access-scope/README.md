# @galerina/module-access-scope

Verified scope checks for `access` declarations.

The language documentation defines `access` as a default-deny capability boundary for one flow, either between the contract and the body or inside the flow's contract. Access blocks in plugin import contracts are also documented and remain admitted. Module-level `access` has no documented scope.

The parser previously accepted module-level `access` blocks without carrying them into GIR. Such blocks now produce `FUNGI-CONTRACT-028`, and the compiler withholds GIR and WASM. Direct GIR emission refuses the same AST nodes. GIR v2 upgrade and validation, downgrade, and kernel extraction refuse serialized module-level access. A flow-level declaration cannot override this refusal.

The policy in `src/module_access_scope.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM whenever it loads the policy.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/module_access_scope.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/module-access-scope.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/module_access_scope.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
