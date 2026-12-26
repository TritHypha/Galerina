# @galerina/gir-contract-metadata

Verified derivation of contract metadata for the Galerina compiler's GIR. `packages/fungi/core/core-compiler/host/gir.mjs` uses this package when it emits GIR, and the existing upgrade to GIR v2 preserves the resulting metadata.

The policy in `src/gir_contract_metadata.fungi` compiles to zero-import WASM. The host adapter verifies the pinned SHA-256 hashes of the source, WAT and WASM before using the policy. Each GIR emission loads a fresh policy when it encounters a contract.

## Metadata

The adapter recognizes the entries produced by the current parser and the legacy `contractSetDecl` entries:

| GIR field | Contract entries |
| --- | --- |
| `hasIntent` | `intent` |
| `hasPrivacy` | `privacy`, `secrets` |
| `hasAuditRequirements` | `audit` |
| `hasSensitivityQualifiers` | `limits`, legacy `sensitivity` |
| `effectCount` | Number of entries across all `effects` sections, up to 65536 |

All direct contracts of a flow are combined, so a later contract cannot clear an earlier restriction. A flow without a contract produces no contract metadata. Malformed syntax trees, accessors and proxies are refused.

## Verification

```js
import { verifyGirContractMetadata } from "./host/index.mjs";

const result = verifyGirContractMetadata({
  flowNode: compiled.ast.children[0],
  contract: compiled.gir.flows[0].contract,
  upgradedContract: upgraded.flows[0].contract,
});
```

`+1` means the metadata in both GIR versions matches the syntax tree, `0` means UNKNOWN and withholds the result, and `-1` means DENY. Every enforcement exit other than `+1` is `-1`. A verified result also contains `publicVerdict`, which is `+1` only when the contract declares no privacy, audit, sensitivity or effect restrictions.

This package records and verifies metadata. It does not resolve reusable contract sets referenced by `use`, authenticate the compiler, or authorize execution or deployment. The legacy TypeScript GIR emitter is unchanged.

## Verify

Run from this package directory:

```text
node ../../../../galerina.mjs check src/gir_contract_metadata.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/gir-contract-metadata.test.mjs
```

The build script compiles twice and compares the results with the committed artifacts. `node wasm/build-wasm.mjs --write` writes rebuilt artifacts; update the pins in `host/index.mjs` if they change. The tests include the passive mutation catalogue in `src/gir_contract_metadata.fungi.mutations.json`. `.gitattributes` preserves LF line endings.
