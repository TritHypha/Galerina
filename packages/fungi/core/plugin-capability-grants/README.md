# @galerina/plugin-capability-grants

Zero-trust resolution of `import plugin safe` and `import plugin assimilate` declarations in the native core compiler, with root-controlled exact dependency-chain capability grants, content-digest pinning on fresh reads, and exact-name callback allowlists.

Both the compiler pipeline (`runCompilerPipeline` / `compileSource` / `checkSource`) and direct `emitGIR` enforce this check. Any error diagnostic withholds GIR and WASM.

## Security model

- **Default-deny for every plugin (including local plugins):** A plugin receives zero capabilities unless explicitly granted by the root module for its exact dependency chain.
- **Exact dependency-chain grants:** A direct plugin has chain `Alias` (depth 1). A transitive plugin imported by `Http` as `Tls` has exact chain `Http->Tls` (depth 2). A plugin cannot self-grant or delegate capabilities to a child plugin unless the root explicitly grants that capability to the exact chain `Http->Tls` **and** the parent `Http` itself holds that capability (monotonic attenuation).
- **Capability intersection:** Effective capabilities at each chain equal `rootChainGrant(chain) ∩ parentEffective ∩ pluginRequested \ explicitlyDenied`. Explicit denies always take precedence.
- **Content-digest pinning on every fresh read:** Each plugin file is read fresh from disk (never cached) and hashed with SHA-256. Any pin mismatch is refused (`FUNGI-PLUGIN-006`). When `requirePins: true`, a missing pin is also refused.
- **Callback exact-name allowlist:** Any callback declared by a plugin must match an exact name allowlisted by root for that chain. Wildcards (`*`) and unlisted names are always refused (`FUNGI-PLUGIN-007`).
- **Per-use verification:** `verifyPluginCapabilityUseK3` re-verifies capability membership against the resolved effective grant table on every use with zero cached authorization.

## Diagnostics

| Code | Meaning |
| --- | --- |
| `FUNGI-PLUGIN-001` | Invalid, missing, duplicate plugin alias, or non-top-level plugin import |
| `FUNGI-PLUGIN-002` | Plugin import path is invalid, unsafe, symlink/junction, or outside allowed root |
| `FUNGI-PLUGIN-003` | Circular plugin import or plugin graph limit exceeded (max 64 plugins, depth 16, 8 MiB total) |
| `FUNGI-PLUGIN-004` | Plugin file missing, unreadable, non-regular, or parse error |
| `FUNGI-PLUGIN-005` | Capability denied, ungranted for exact dependency chain, or violates monotonic attenuation |
| `FUNGI-PLUGIN-006` | Content-digest pin mismatch or missing required lockfile pin |
| `FUNGI-PLUGIN-007` | Callback name not in root exact-name allowlist or wildcard callback refused |

## Verify

```text
node ../../../../galerina.mjs check src/plugin_capability_grants.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/plugin-capability-grants.test.mjs
```
