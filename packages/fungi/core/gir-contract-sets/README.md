# @galerina/gir-contract-sets

Verified resolution of reusable contract sets for the Galerina compiler's GIR. `packages/fungi/core/core-compiler/host/gir.mjs` uses this package when a flow contract refers to a contract set with `use Name`. The existing upgrade to GIR v2 preserves the resulting metadata.

Only declarations at program scope are resolved. Each reference must name exactly one contract set, and a flow may use at most 64 distinct sets. Missing, duplicate or malformed references are refused. The compiler pipeline returns an error diagnostic and withholds GIR and WASM when resolution fails. The parser reports an error for unrecognized content inside a contract set.

| Contract set section | GIR metadata |
| --- | --- |
| `audit` | Sets `hasAuditRequirements` |
| `rules`, `events` | Sets `hasSensitivityQualifiers` as a conservative restriction |
| `types` | Adds no restriction |

Inherited sections never clear direct restrictions, add effects or grant authority. Other sections are refused. Flows without contract-set references retain their existing metadata.

The policy in `src/gir_contract_sets.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM before using the policy.

`verifyGirContractSets({ program, flowNode, contract, upgradedContract })` checks both GIR versions against the program and returns the resolved contract-set content on success. `+1` means verified, `0` means UNKNOWN and withholds the result, and `-1` means DENY. Every enforcement exit other than `+1` is `-1`.

GIR records inherited restrictions as metadata flags; it does not store the full content of each contract set. This package does not authenticate the compiler or authorize execution or deployment. The legacy TypeScript compiler is unchanged.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/gir_contract_sets.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/gir-contract-sets.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/gir_contract_sets.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
