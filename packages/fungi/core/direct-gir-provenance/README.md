# @galerina/direct-gir-provenance

Verified provenance and validation for direct `emitGIR` calls in `packages/fungi/core/core-compiler/host/gir.mjs`.

- `parseProgram` privately records each program AST, its flows and its source. Emission refuses an AST without this record, or one whose AST or flows changed after parsing, with `FUNGI-GIR-PROVENANCE`.
- A rebuilt AST can be emitted by passing `{ source, file, requireVersionHeader }` as the fourth argument to `emitGIR`. The source is parsed again and must produce the same AST and flows.
- `analyzeGirLowering` is used by termination analysis. It returns only diagnostics and a flow count, never GIR, and still refuses parse errors.
- Direct emission runs the same syntax-safety and integer range checks as the compiler pipeline. Pass `strictUnknownAsError: true` to treat unproven overflow as an error. Warnings still allow emission.

- Before any lowering traversal, `emitGIR` and `analyzeGirLowering` iteratively check the AST and its flows. A cycle produces `FUNGI-GIR-CYCLE`. Nesting deeper than 3,072 object levels produces `FUNGI-GIR-DEPTH`, and more than 2,000,000 expanded objects produces `FUNGI-GIR-SIZE`. Accessors, inherited custom prototypes and unreadable objects produce `FUNGI-GIR-STRUCTURE` without invoking getters. The compiler pipeline runs the same check before its recursive stages. These errors withhold GIR and WASM. Shared acyclic nodes remain valid.

- Every direct emission repeats the compiler pipeline's type-signature, effect and governance checks, using the same shared functions. A governance opt-down produces `FUNGI-CONFIG-GOV-001`. An effect result that reports an effect the flow does not declare, or a malformed effect result, produces `FUNGI-GIR-EFFECT`. Caller options cannot disable these checks, and no decision is reused between calls. The shared type-signature check still allows nominal types.

- Both the compiler pipeline and direct emission check returned values against the declared return type with `host/return-types.mjs`. The check covers literals, local bindings, parameters, known local flow calls, operators, and `Ok`, `Err` and `Some`, including returns in branches, loops and match arms. A definite mismatch produces `FUNGI-TYPE-008` and withholds GIR and WASM. Type aliases, `Int`/`Int32`, and lossless numeric widening are preserved. When a type cannot be determined, it remains UNKNOWN and this check does not report a mismatch.

- The same shared check also verifies annotated local binding initializers and assignments to typed bindings (`FUNGI-TYPE-002`), and positional and named arguments to known local flow calls (`FUNGI-TYPE-005`). These use the same conversions, aliases and UNKNOWN handling, and a definite mismatch withholds GIR and WASM.

- Both paths also check record literals against declared closed records, including nested records and records inside `Ok`, `Err` and `Some`. Unknown, missing, duplicate and wrongly typed fields are refused, as is a named literal of a different record type. Member access infers the declared field type, and access to an unknown field on a known closed record is refused. These errors withhold GIR and WASM.

- Both paths infer anonymous record types and the results of match expressions. An anonymous record is refused where a non-record type is expected, and accessing a field it does not contain is refused. Match arms must produce compatible values, and each arm is checked against the expected type in returns, bindings, assignments, local call arguments and record fields. These errors withhold GIR and WASM.

- Both paths check argument binding for calls to known local flows, including local functions and step calls. Missing required arguments and extra arguments produce `FUNGI-TYPE-007`; unknown named arguments and duplicate arguments produce `FUNGI-TYPE-005`. Positional and named arguments remain supported. These errors withhold GIR and WASM.

- Both paths refuse a positional argument that follows a named argument with `FUNGI-TYPE-005`. Duplicate flow declarations, duplicate local functions, local functions that shadow a module flow, and duplicate parameter names produce `FUNGI-NAME-002`. These errors withhold GIR and WASM.

- `emitExpr(expression, program)` and branch-exit lowering preserve the values of named arguments and place them in the callee's parameter order. `emitExpr` refuses named calls when it cannot resolve the callee. Branch-exit lowering gives its WASM backend an equivalent positional program and verifies the resulting artifacts against the original source.

- Both the compiler pipeline and direct emission derive observed effects from calls with `host/effects.mjs`, following local flow calls iteratively, including recursive calls. A pure flow that performs an effect, including `print`, produces `FUNGI-EFFECT-003`. An undeclared effect in another flow produces `FUNGI-EFFECT-001`; console output remains permitted in non-pure flows without a declaration. A side effect inside a compute block produces `FUNGI-COMPUTE-009`; compute blocks still allow pure computation and model inference. These errors withhold GIR and WASM. Effects of imported or otherwise unknown calls are not resolved across modules.

The policy in `src/direct_gir_provenance.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/direct_gir_provenance.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/direct-gir-provenance.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/direct_gir_provenance.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
