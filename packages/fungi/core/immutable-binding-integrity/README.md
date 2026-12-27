# @galerina/immutable-binding-integrity

Refuses reassignment of immutable bindings in the native core compiler.

- `let`, `readonly`, `static`, parameters, match bindings and loop variables are immutable. Reassigning one produces the error `FUNGI-BINDING-005` (`IMMUTABLE_BINDING_REASSIGNED`), the same diagnostic used by the CLI.
- Assignments to `mut` bindings remain valid. Resolution follows lexical scopes, so an inner binding shadows an outer binding only within its own scope.
- The compiler pipeline (`compileSource` and `checkSource`) and direct `emitGIR` both run this check. An error withholds GIR and WASM.
- Assignments to undeclared names, names used before declaration, and names outside their scope produce `FUNGI-NAME-001` (`UNDECLARED_NAME`).
- A direct assignment in a `compute target` block inside a flow can define a new immutable output, which is visible after the block. The target must be recognized, and every target other than `cpu` must declare a recognized fallback. A missing or unrecognized fallback produces `FUNGI-TARGET-001`. Reassigning a compute output produces `FUNGI-BINDING-005`.

## Reading names

The same checks refuse a read of a variable name when it is undeclared, used before its declaration, or outside its scope. The diagnostic is `FUNGI-NAME-001`. This covers names that do not begin with an uppercase letter, and capitalized names that are declared as local bindings elsewhere in the program. Parameters, local bindings, match and loop bindings, module declarations, declared vaults, compute-block outputs, and a closed list of built-in values, functions, types and standard-library modules remain readable. Record field labels and named-argument labels are not reads; their values are checked.

The qualified runtime namespaces `security`, `sink_monitor`, `console`, `shell` can be used only as the receiver of a member access or method call. Resolving a built-in does not grant permission to perform an effect. This package does not read imported files or accept caller-supplied linked modules.

Direct calls and step calls also produce `FUNGI-NAME-001` when the target is malformed, is a scalar binding, is an unqualified runtime namespace, or names a local binding or local function that is not visible in the current scope. Declared flows, local functions in scope, built-ins and plugin aliases remain valid.

This check does not yet refuse every direct call or capitalized type and module name that is otherwise unknown, because many existing files call functions in other files or use undocumented module names. Cross-file calls are therefore not resolved by this package.

The policy in `src/immutable_binding_integrity.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM when the policy is first loaded.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/immutable_binding_integrity.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/immutable-binding-integrity.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/immutable_binding_integrity.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
