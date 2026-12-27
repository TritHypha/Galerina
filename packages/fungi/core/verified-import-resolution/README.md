# @galerina/verified-import-resolution

Verifies explicit module imports in the native core compiler. The compiler pipeline (\`compileSource\` and \`checkSource\`) and direct \`emitGIR\` both run this check. An error withholds GIR and WASM.

## Imports

- \`import "./module.fungi"\` imports every exported declaration of the module.
- \`import { name, other } from "./module.fungi"\` imports only the named declarations. A named import selects which module provides a name when several imported modules export the same name. Without such a selection, an ambiguous name is refused.
- Each import must be a top-level, relative path beginning with \`./\` or \`../\` and ending in \`.fungi\`. Paths use forward slashes and must match the exact spelling of each file and directory.

## Allowed root and file access

The allowed root is the nearest directory containing \`.git\`, starting from the directory of the source file. A source file outside a Git repository can import only from its own directory and the directories below it. Absolute paths, drive letters, backslashes, hidden path segments, reserved device names, and any path that leaves the root are refused before the imported file is read. Symbolic links and junctions below the root are refused. Imported files must be regular UTF-8 files with a version header.

The graph is limited to 128 modules, including the entry file, and 64 import levels. Each imported file is limited to 1 MiB, and all imported files together to 8 MiB. Files are read again for every compilation; no resolution result is retained.

## Exports

A module can mark module-level declarations with \`export\` or \`private\`. If a module uses either modifier, only its \`export\` declarations can be imported. Unmarked declarations in that module are private.

A module that uses neither modifier keeps the existing DAG-merge behaviour: its module-level declarations can be imported. Local variables, parameters and nested functions are never exported. Imports are not re-exported transitively. Importing a name does not grant any effect or capability.

Every module in the import graph is checked. Direct calls, step calls, type references and record constructions must resolve to a local declaration, an exported declaration of a direct import, or a documented built-in.

## Diagnostics

| Code | Meaning |
| --- | --- |
| \`FUNGI-MODULE-002\` | Import path is invalid, unsafe or outside the allowed root |
| \`FUNGI-MODULE-003\` | Circular import |
| \`FUNGI-MODULE-004\` | Imported module was not found |
| \`FUNGI-MODULE-007\` | Unsupported or malformed import |
| \`FUNGI-MODULE-008\` | Imported module cannot be read or parsed |
| \`FUNGI-MODULE-009\` | Import limit exceeded |
| \`FUNGI-MODULE-010\` | Name is not exported or cannot be resolved |
| \`FUNGI-MODULE-011\` | Ambiguous imported name |

## Limits

Plugin imports (\`import plugin ...\`) are not resolved by this package. This check does not link imported bodies into GIR or WASM, and it does not infer the types or effects of imported calls. Files without imports keep their existing name-checking behaviour. The file checks reduce, but cannot eliminate, races with another process that changes the filesystem during compilation.

## Verify

The policy in \`src/verified_import_resolution.fungi\` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM.

Run from this package directory:

\`\`\`text
node ../../../../galerina.mjs check src/verified_import_resolution.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/verified-import-resolution.test.mjs
\`\`\`

The build script compiles twice and compares the results with the committed artifacts. \`node wasm/build-wasm.mjs --write\` writes rebuilt artifacts; update the pins in \`host/index.mjs\` if they change. The tests include the passive mutation catalogue in \`src/verified_import_resolution.fungi.mutations.json\`.
