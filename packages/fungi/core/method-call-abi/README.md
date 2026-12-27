# @galerina/method-call-abi

Zero-import `.fungi` WASM kernel and host adapter for **Slice 84** (Blood Recommendation #2 under zero-trust Kleene K3):

1. **One consistent tiered method resolver** (`resolveMethodK3`):
   - Strict precedence tiers: `Intrinsic (1) > Companion (2) > TraitHelper (3) > TraitMethod (4)`.
   - First nonempty tier wins: `1` match yields `+1` ALLOW; `>= 2` matches in the same tier yield `-1` DENY (`AMBIGUOUS_METHOD`, never guessed); `0` matches across all tiers yield `-1` DENY (`MISSING_METHOD`).
   - Unresolved receiver heads yield `0` UNKNOWN (`PENDING_RECEIVER`, withheld from production emission by `mcaExitK3`).
2. **Post-link call ABI verification** (`verifyPostLinkCallAbiK3`):
   - Rechecks every call site against its linked callee for:
     - unique callee resolution (missing or duplicate => `-1` DENY),
     - exact argument count (`argCount === paramCount`, bounded by `MAX_PARAMS`),
     - exact `read` / `write` / `move` ownership convention agreement per argument,
     - return type agreement (`+1` match, `0` unknown, `-1` mismatch).
   - Refuses production links on any non-`+1` verdict (`mcaProductionLinkGateK3` + `mcaExitK3`).

## Compiler Wiring

- `packages/fungi/core/core-compiler/host/v2-memory-link.mjs` (`validateLinkTable` + re-exports)
- `packages/fungi/core/core-compiler/host/pipeline.mjs` (`runCompilerPipeline`)
- `packages/fungi/core/direct-gir-provenance/host/index.mjs` (`verifyDirectEmission`)

## Verification

```bash
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/method-call-abi.test.mjs
```
