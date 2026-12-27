# Revocation-list freshness

Slice 78 adds signed issuance time, expiry, and a monotonic sequence number to
Galerina's revocation lists. The decision policy is in
`src/revocation_freshness.fungi` and is compiled into pinned, zero-import WASM.
K3 results are +1 (allow), 0 (unknown), and -1 (deny). Only +1 admits a list.

## Format and verification

A version 2 list contains `schemaVersion: 2`, `appendOnly: true`,
`issuedAt`, `expiresAt`, `sequence`, `revoked`, and the pinned root's
Ed25519 `signature`. An existing `note` is preserved. Times are canonical UTC
ISO 8601 strings with milliseconds. The sequence is a positive safe integer.
The signature covers the whole object except `signature`, using the existing
UTF-8 JSON encoding with two-space indentation and no trailing newline.

`loadTrustedRevocationSnapshot()` and `assertRegistryTrustworthy()` in
`governance/revocation-registry.mjs` enforce the same rules in every profile:

- The list is valid from `issuedAt`, inclusive, until `expiresAt`, exclusive.
  Future-dated lists are refused without a clock-skew allowance. The validity
  period must be positive and no longer than 30 days.
- A lower sequence than the local checkpoint is refused. The same sequence is
  accepted only if the signed content and signer are identical. Higher sequences
  may skip numbers.
- Every previously recorded revocation, including all of its metadata, must
  remain unchanged. The issuance time cannot move backwards.
- A snapshot already loaded by a caller also refuses use after it expires or if
  the clock moves before its issuance time.

After verifying the signature, the verifier records the accepted list in
`governance/revocations-checkpoint.json`. The checkpoint is local, public,
and ignored by Git. Updates use an exclusive lock and atomic replacement.
A damaged checkpoint, a held lock, or an unwritable checkpoint directory causes
refusal. If a process crashes and leaves `revocations-checkpoint.json.lock`,
stop all verifiers and confirm that no process owns the lock before removing
only that lock file. Do not delete the checkpoint.

The checkpoint protects against rollback only while it is retained. Someone who
can delete or alter local checkpoint files can reset that local history.
A fresh checkout has no checkpoint and accepts the first valid version 2 list it
sees. Keep checkpoints on persistent storage and distribute the latest signed
list through a trusted channel. The read-only governance directory of the
container runtime image cannot store this checkpoint, so that deployment remains
refused until a persistent checkpoint location is provided.

The older `loadRevokedKeyIds()` and `isKeyRevoked()` functions only inspect
recorded entries. They do not authorize signing, execution, or verification.

## Transition from version 1

The existing `governance/revocations.json` is a signed version 1 list with no
issuance time, expiry, or sequence. It is not treated as equivalent to version 2.
Both verifiers refuse version 1 and unknown formats immediately, before and after
the first version 2 list is accepted. There is no grace period or compatibility
switch.

Until the root holder issues and installs a version 2 list, operations that need
the repository's revocation list fail closed. This includes building, running,
and verifying signed programs, bridge attestation, and artifact verification
through those gates. Non-executing static checks remain available. The existing
revocation entries remain recorded. This change does not modify the existing
list or the trust anchor.

## Later offline issuance

These steps replace `governance/sign-revocations.mjs`. That old command is
disabled and exits without reading keys or changing files. It prints directions
to this procedure. The replacement can renew a list and add revocations with an
optional reason. It never reads a private key and never replaces the active list.

Run the online commands from the Galerina repository root. Create a separate,
empty output directory outside the repository, for example `D:\revocation-issuance`.
The tool refuses to overwrite an existing output file.

1. Prepare an unsigned draft. The default validity is 7 days; `--days` accepts
   1 through 30. The draft verifies the current list against the existing pinned
   root and copies every existing revocation and the note.

   `
   node packages/fungi/core/revocation-freshness/host/issue.mjs draft --root . --out D:/revocation-issuance/revocations.draft.json --days 7
   `

   To add revocations, append `--revoke <16-hex-key-id>` for each key, and
   optionally `--reason "reason for revocation"`. Do not manually edit the
   active list: an edited list no longer has a valid signature.

2. Export the exact bytes to sign:

   `
   node packages/fungi/core/revocation-freshness/host/issue.mjs signing-bytes --draft D:/revocation-issuance/revocations.draft.json --out D:/revocation-issuance/revocations.signbytes
   `

3. Transfer both files to the offline machine. Review the draft there:
   `schemaVersion` must be 2, the sequence must be greater than the previous
   version 2 sequence (the first version 2 list is normally 1), the times must
   be correct, and every earlier revocation must still be present. Confirm that
   the signing-bytes file equals the draft without its final newline.

   Sign the signing-bytes file itself with the existing pinned root
   `21415420b447e219`, using pure Ed25519. For example, on the offline machine
   with OpenSSL:

   `
   openssl pkeyutl -sign -rawin -inkey <offline-root-key> -in revocations.signbytes -out revocations.sig
   `

   The result must be a raw 64-byte signature. Do not sign a separate hash of
   the file, and do not sign the draft file with its trailing newline. Keep the
   root key offline.

4. Transfer only the signature back and attach it:

   `
   node packages/fungi/core/revocation-freshness/host/issue.mjs attach --root . --draft D:/revocation-issuance/revocations.draft.json --signature D:/revocation-issuance/revocations.sig --out D:/revocation-issuance/revocations.signed.json
   node packages/fungi/core/revocation-freshness/host/issue.mjs verify --root . --signed D:/revocation-issuance/revocations.signed.json
   `

   Both commands check the pinned root signature, validity, sequence, and
   preservation of existing revocations. Neither changes the active list or the
   checkpoint.

5. After reviewing the result, the root holder can install the signed file:

   `
   Copy-Item D:/revocation-issuance/revocations.signed.json governance/revocations.json
   node --input-type=module -e "import { loadTrustedRevocationSnapshot } from './governance/revocation-registry.mjs'; const s = loadTrustedRevocationSnapshot('.'); console.log(s.sequence, s.issuedAt, s.expiresAt, s.keyIds);"
   `

   Commit only `governance/revocations.json` when publishing the new list.
   Do not commit the local checkpoint. No trust-anchor change is required.

Repeat these steps before expiry. An expired version 2 list can still be used by
the issuance tool as the authenticated source for a renewal, but verifiers will
not accept the expired list. If a draft expires before it is attached, create a
new draft in a new output directory.

## Proposed delegated renewal issuer

This proposal is not implemented. Currently only the pinned root can sign a
revocation list.

The offline root could sign a time-limited delegation for a separate renewal
issuer. The delegation would have a distinct signing domain and specify the
issuer's public key, the single purpose `revocation-list.renew`, a validity
period, a minimum sequence, and a maximum list lifetime. The issuer would be
unable to sign programs, certificates, trust anchors, or further delegations.

The safest initial scope is renewal only: the delegated issuer could advance the
sequence and set new times, while copying the revocation entries exactly from a
root-approved list. Adding revocations would still require the root. A later
extension could allow the issuer to add revocations, but never remove or change
them.

Verifiers would check the delegation on every use, refuse an expired or revoked
issuer, and cap the list's expiry at the delegation's expiry. The checkpoint
would record the delegation so that an older delegation or list could not be
replayed. The root could revoke the issuer by publishing a root-signed list.
Because a revoked issuer cannot necessarily be reported by that same issuer,
the delegation should be short-lived. The renewal key should be held by a
protected service and should not be stored in a plaintext environment file.

## Build and test

```sh
node packages/fungi/core/revocation-freshness/wasm/build-wasm.mjs
node galerina.mjs check packages/fungi/core/revocation-freshness/src/revocation_freshness.fungi --strict-types --strict-governance
node --test --test-concurrency=1 packages/fungi/core/revocation-freshness/tests/revocation-freshness.test.mjs
node galerina.mjs test packages/fungi/core/revocation-freshness/src/revocation_freshness.fungi --mutations
```

If the policy changes, rebuild with `--write` and update the pins in
`host/index.mjs` after reviewing the generated artifacts.
