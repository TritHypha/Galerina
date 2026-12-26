# @galerina/branch-local-lowering

Verified lowering and lexical scope checks for local bindings inside branches. `packages-ts/galerina-core-compiler/src/wat-emitter.ts` uses this package when it emits WASM.

A final `if`/`else` branch now evaluates the local bindings that its result uses. A nested conditional that returns from both branches returns its value directly from the function. Branches that do not need this lowering retain their existing output. The compiler refuses a reference to a branch-local binding before its declaration, in a sibling branch, or after the branch ends.

The policy in `src/branch_local_lowering.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM before using the policy. `+1` means verified, `0` means UNKNOWN or no change to existing lowering, and `-1` means DENY. `blDeclareK3` returns `2` when a fresh WASM local name is required.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/branch_local_lowering.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/branch-local-lowering.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/branch_local_lowering.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
