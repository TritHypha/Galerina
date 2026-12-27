# Revocation-list freshness

Slice 78 adds signed issuance time, expiry, and a monotonic sequence number to
Galerina's revocation lists. The decision policy is in
`src/revocation_freshness.fungi` and is compiled into pinned, zero-import WASM.
K3 results are +1 (allow), 0 (unknown), and -1 (deny). Only +1 admits a list.

## Format and verification

A version 2 list contains `schemaVersion: 2`, `appendOnly: true`,
`issuedAt`, `expiresAt`, `sequence`, `revoked`, and the pinned root's
Ed25519 `signature`, or the signature of a delegated renewal issuer. An existing `note` is preserved. Times are canonical UTC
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
list through a trusted channel. Containers use the separate persistent location
described under Protected container checkpoints.

The older `loadRevokedKeyIds()` and `isKeyRevoked()` functions only inspect
recorded entries. They do not authorize signing, execution, or verification.

## Transition from version 1

The existing `governance/revocations.json` is a signed version 1 list with no
issuance time, expiry, or sequence. It is not treated as equivalent to version 2.
Both verifiers refuse version 1 and unknown formats immediately, before and after
the first version 2 list is accepted. There is no grace period or compatibility
switch.

Until the root holder, or a renewal issuer delegated by that root, issues and installs a version 2 list, operations that need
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

## Delegated renewal

Slice 79 lets the offline root delegate renewal to one separate issuer. The
delegation is stored as the public file
`governance/revocation-renewal-delegation.json`. Its only purpose is
`revocation-list.renew`, and both the delegation and the lists it authorizes
use signing domains separate from package, program, and hardware certificates.
The issuer key must differ from the root, other governance keys, and package,
registry, program, and hardware certificate issuers.

The delegated issuer can renew a list and add revocations. It cannot remove or
change an earlier revocation, change the list's note, add other fields, change
trust anchors, issue certificates, or delegate further. A delegation lasts at
most 90 days. Each list lasts at most the delegation's `maxListDays` (7 days by
default, 30 at most), and its expiry is capped at the delegation's expiry.
When the delegation expires, delegated lists are refused until the root approves
a replacement or signs a list itself.

### Initial setup with one offline approval

For initial activation, use the [two-step activation procedure](../certificate-service/README.md#two-step-activation). The setup command prepares all three protected issuer keys and exports one approval request. After offline signing, the activate command installs the delegations and creates the first fresh revocation list while preserving existing revocations. The CLI then starts the protected service automatically when needed. The steps below remain available for manual setup.

Perform this setup on a host before configuring external checkpoint storage.
The delegation itself contains the root-approved baseline of existing
revocations, so it can start directly from the existing legacy list. No
preliminary root-signed version 2 list is needed, and legacy lists remain
refused by verifiers.

1. Provision a dedicated Ed25519 renewal key with the protected certificate
   service described in `../certificate-service/README.md`. That service also
   provisions separate hardware and program issuer keys and prepares one
   combined approval for all three. Export only the public key.

2. Draft the delegation and export the exact signing bytes to a separate output
   directory:

   ```sh
   node packages/fungi/core/revocation-freshness/host/renewal.mjs draft-delegation --root . --issuer-public D:/revocation-issuance/renewal.pub.pem --days 90 --list-days 7 --out D:/revocation-issuance/delegation.draft.json
   node packages/fungi/core/revocation-freshness/host/renewal.mjs signing-bytes --draft D:/revocation-issuance/delegation.draft.json --out D:/revocation-issuance/delegation.signbytes
   ```

3. Transfer the draft and signing bytes to the offline machine. Review the
   purpose, issuer public key, validity period, list lifetime, and baseline
   revocations. The signing bytes are
   `galerina.revocation-renewal-delegation.sig.v1`, followed by one zero byte,
   followed by canonical JSON with sorted object keys and no whitespace.
   Confirm the bytes against the draft before signing them.

   One offline approval produces two raw signatures over those same bytes:
   pure Ed25519 and pure ML-DSA-65, using the existing pinned root keys. Both
   are required. Transfer back only the raw signature files.

   ```sh
   openssl pkeyutl -sign -rawin -inkey <offline-root-ed25519-key> -in delegation.signbytes -out delegation.ed25519.sig
   openssl pkeyutl -sign -rawin -inkey <offline-root-mldsa65-key> -in delegation.signbytes -out delegation.mldsa65.sig
   ```

4. Attach and verify both signatures, then install the public delegation:

   ```sh
   node packages/fungi/core/revocation-freshness/host/renewal.mjs attach --root . --draft D:/revocation-issuance/delegation.draft.json --ed25519 D:/revocation-issuance/delegation.ed25519.sig --mldsa D:/revocation-issuance/delegation.mldsa65.sig --out D:/revocation-issuance/delegation.signed.json
   Copy-Item D:/revocation-issuance/delegation.signed.json governance/revocation-renewal-delegation.json
   ```

5. The protected service manager supplies the renewal private key through
   standard input to create the first version 2 list and every later renewal:

   ```sh
   node packages/fungi/core/revocation-freshness/host/renewal.mjs renew --root . --out D:/revocation-issuance/revocations.renewed.json
   ```

   Append `--revoke <16-hex-key-id>` and optionally `--reason "reason"` to add
   revocations. Use a new output filename for each run. The command never
   replaces the active list. After checking the output, install it as
   `governance/revocations.json`. Publish both the public delegation and the
   first list together. Subsequent renewals publish only the new list.

### Independent root revocation and recovery

The root can revoke a renewal issuer without the issuer's cooperation and
without relying on the current revocation list:

```sh
node packages/fungi/core/revocation-freshness/host/renewal.mjs draft-denial --root . --revoke <renewal-issuer-key-id> --out D:/revocation-recovery/denial.draft.json
node packages/fungi/core/revocation-freshness/host/renewal.mjs signing-bytes --draft D:/revocation-recovery/denial.draft.json --out D:/revocation-recovery/denial.signbytes
```

Sign the exported bytes offline with both root keys, attach the signatures with
the same `attach` command, and install the result as
`governance/revocation-renewal-denials.json`. Verifiers immediately refuse
lists signed by that issuer. Recorded denials are permanent; deleting or rolling
back a recorded denial notice causes refusal. The root can also revoke the
issuer by signing a revocation list directly.

After a denial, verification remains closed until the root restores service in
one of two ways:

- Prepare a root recovery list with `renewal.mjs recover --root . --out <file>`.
  Export its signing bytes with `issue.mjs signing-bytes`, sign them offline
  with the root Ed25519 key, and use
  `renewal.mjs attach-recovery --root . --draft <file> --signature <file> --out <file>`.
  Install the result as `governance/revocations.json`.
- Prepare a replacement delegation for a different issuer with
  `renewal.mjs recover-delegation`, using the same arguments as
  `draft-delegation`. Sign and install it as above, install the new issuer's
  first list, and distribute both files together.

Recovery uses the root-signed delegation baseline, the local checkpoint, any
authenticated current list, and root denials. Perform recovery on a verifier
that holds the latest checkpoint, because revocations added by a compromised
issuer may exist only there. For a planned replacement before expiry, use
`draft-delegation` and distribute the replacement delegation and its first list
together.

### Protected container checkpoints

The container runtime image stores checkpoints in
`/var/lib/galerina/revocation-checkpoints`, outside the read-only
`/app/governance` directory. The directory is owned by the runtime user with
mode `0700`, and checkpoint files use mode `0600`. The image contains no
initial checkpoint.

Create a named volume and initialize it once, after installing a valid version 2
list in the image:

```sh
docker volume create galerina-revocation-checkpoints
docker run --rm --read-only --mount type=volume,source=galerina-revocation-checkpoints,target=/var/lib/galerina/revocation-checkpoints galerina-app node packages/fungi/core/revocation-freshness/host/checkpoint.mjs init
docker run --rm --read-only --tmpfs /tmp --mount type=volume,source=galerina-revocation-checkpoints,target=/var/lib/galerina/revocation-checkpoints -p 8787:8787 galerina-app
```

Reuse that named volume whenever the container is replaced. A bind mount must
already be owned by uid 1000 and have mode `0700`. Docker creates a missing
named volume automatically, but the new volume has no checkpoint, so the server
refuses to start.

Outside the container, set `GALERINA_REVOCATION_CHECKPOINT_DIR` to an absolute
directory outside the project and run
`node packages/fungi/core/revocation-freshness/host/checkpoint.mjs init --root .`
once. The image rejects an environment value that differs from its baked-in
location. On Windows, the operator must restrict the directory's access control
list to the service account; the verifier checks ownership and mode bits on
POSIX systems.

Initialization verifies the current list and preserves any existing local
checkpoint, including its rollback restrictions. External storage never
initializes itself during normal verification. Every checkpoint also has a
`.initialized` marker. If the checkpoint is missing after initialization,
verification refuses to continue. Restore the latest checkpoint and marker from
a protected backup rather than resetting rollback protection.

## Build and test

```sh
node packages/fungi/core/revocation-freshness/wasm/build-wasm.mjs
node galerina.mjs check packages/fungi/core/revocation-freshness/src/revocation_freshness.fungi --strict-types --strict-governance
node --test --test-concurrency=1 packages/fungi/core/revocation-freshness/tests/revocation-freshness.test.mjs packages/fungi/core/revocation-freshness/tests/revocation-renewal.test.mjs
node galerina.mjs test packages/fungi/core/revocation-freshness/src/revocation_freshness.fungi --mutations
```

If the policy changes, rebuild with `--write` and update the pins in
`host/index.mjs` after reviewing the generated artifacts.
