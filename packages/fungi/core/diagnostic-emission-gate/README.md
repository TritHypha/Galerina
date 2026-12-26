# @galerina/diagnostic-emission-gate

Verified gate for compiler diagnostics in `packages/fungi/core/core-compiler/host/`.

- Any error-severity diagnostic from lexing, parsing, syntax safety, type checking or range checking withholds GIR and WASM.
- Rejected governance modes, invalid GIR, invalid WASM or WASM with imports, and unsupported targets also withhold both outputs.
- Warnings and informational diagnostics do not prevent emission. Diagnostics with an unknown severity withhold output.
- `parseProgram` records errors in the optional `parseErrors` property of the program AST, and `emitGIR` refuses an AST carrying that property.

The policy in `src/diagnostic_emission_gate.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/diagnostic_emission_gate.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/diagnostic-emission-gate.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/diagnostic_emission_gate.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
