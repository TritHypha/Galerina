# Governance revocation and automatic program signing

Every profile requires a pinned, signed revocation snapshot before building,
running, or verifying a signed program. Missing, unsigned, invalid, or revoked
state stops the operation. `galerina check` and other static checks that do not
execute or sign a program do not require this snapshot.

## Developer workflow

```sh
galerina run app.fungi --invoke main
galerina build app.fungi
galerina verify app.fungi
galerina run app.fungi --signed-artifact --invoke main
```

If `galerina run` finds no manifest, it builds and signs the source automatically.
If the developer edits the source, the next direct source run authenticates the
previous manifest, rebuilds, and signs the edited source through the same checks.
An unsigned, tampered, or revoked previous manifest is refused and is not replaced.

Use `--signed-artifact` to run only an existing signed artifact. This mode never
builds or renews anything. A changed source file, a missing manifest, or a
tampered manifest causes a refusal. `galerina verify` also only verifies.

When a program delegation is installed, both `build` and automatic `run` request
a certificate from the delegated service over local IPC. The developer does not
receive or manage the issuer key. Each certificate is bound to one manifest and
lasts at most 24 hours. An authentic expired certificate is renewed automatically
by a direct source run.

If the delegation is invalid, expired, revoked, or its service is unavailable,
signing stops. There is no fallback to another signing key.

If no program delegation has ever been installed, an automatic run in an
explicitly selected development or test profile creates an Ed25519 key in memory,
signs that run, and discards the private key. The next run creates a new key.
This signature is not a persistent trusted artifact. An automatic run passes its
public key to that run only, so a later `galerina verify` or `--signed-artifact`
refuses it. Every other profile refuses to create or run such a program.

## Profiles

| Profile | Development-signed programs |
|---|---|
| Unset, empty, or whitespace only | Refused; root-authorized trust is required |
| `dev`, `develop`, `development`, `test`, `testing`, `local` | Accepted only with a valid signature and a trusted, signed revocation snapshot that does not revoke the signer |
| `production` | Refused |
| Any unrecognized value | Refused; treated as production |

Profile values are trimmed and compared without case sensitivity. The default
and production profiles accept the pinned root, a root-delegated registry signer,
or a production program certificate. Hardware-sensor certificates cannot sign
programs.

To run an isolated development program, explicitly set `GALERINA_PROFILE=dev`
(PowerShell: `$env:GALERINA_PROFILE = "dev"`). Clear it afterwards with
`Remove-Item Env:GALERINA_PROFILE`.

Static checks do not require a development profile. With no profile selected,
compilation keeps its previous diagnostic behavior, but signing, verification,
fusion, and execution still require root-authorized trust.

## Removed delegations

The certificate service and the CLI record that delegated signing is required by
creating the public file `governance/program-certificate-required.json`. This
file grants no authority. If `governance/program-certificate-policy.json` is
missing, the CLI refuses a development fallback when any of the following shows
that a delegation existed:

- the persistent record above, in the project or in the CLI installation;
- the Git index, HEAD, or the history of HEAD contains the policy file;
- an existing build manifest contains a delegated program certificate;
- the CLI installation itself has a program delegation.

This refusal also applies in explicit development and test profiles, including
when the build directory has been deleted. Administrators should commit the
policy and the persistent record together. Someone who can delete every
independent record can remove this local evidence; the default, production, and
unknown profiles still refuse development-signed programs in that case.

## Explicit builds and development verification receipts

Explicit `galerina build` uses the delegated certificate service whenever a
program delegation is installed, in every profile. Without a delegation, an
explicitly selected development or test profile creates an Ed25519 key in memory,
signs the build, and discards the private key. The default, production, and
unknown profiles refuse this build unless an explicitly supplied process
credential is authorized by the pinned root. Incomplete credentials are refused.

Neither `galerina build` nor `governance/key-lifecycle.mjs` creates, reads, or
overwrites `.env.galerina-signing`. `provisionDevKey()` always refuses. Existing
files are left untouched.

An explicit development build prints a public receipt:

    Development verification receipt (public): dev1.<public key>.<manifest SHA-256>

Retain that receipt from the build output and supply it to a later development
step:

    galerina verify app.fungi --dev-receipt <receipt>
    galerina run app.fungi --dev-receipt <receipt> --invoke main

The receipt contains only the public key and the SHA-256 of the exact manifest
bytes. The CLI does not save it or load it from the project. Verification still
checks the signature and the signed revocation snapshot. A run with a receipt
never rebuilds. `galerina deploy --dev` passes the receipt between its build and
verification steps in memory. Default, production, and unknown profiles refuse
development receipts.

Limitations:

- A receipt is useful only if the caller retained it directly from a trusted
  build. Reconstructing a receipt from an untrusted artifact provides no trust.
- A receipt has no expiry time. Revoking its key or replacing the artifact stops
  its use. If the receipt is lost, rebuild the program.
- Development receipts never grant production trust. Use the delegated service
  for artifacts that must be trusted in production.
- The separate manual `galerina keygen` command can still write
  `.env.galerina-signing` for an offline ceremony. Builds do not use that file.
  `governance/sign-revocations.mjs` is disabled; use the offline issuance
  procedure in `packages/fungi/core/revocation-freshness/README.md`.
  Existing legacy files should be reviewed by their owner.

Package builds omit absent optional `fuse.provides` and `fuse.seam` fields before
signing, because canonical CBOR cannot encode null. The fuse loader treats an
absent field as no capability or seam. Delegated and development package builds
both write canonical CBOR, and verification still requires canonical CBOR.

## Administrator setup

This is a one-time setup by the administrator. The root private keys stay offline.

1. Provision a separate Ed25519 issuer key in the protected service manager.
   Do not reuse the root key or a hardware-sensor issuer key.
2. From the directory containing the public `governance/` trust files, print an
   unsigned policy draft:

   ```sh
   node /path/to/Galerina/packages/fungi/core/governance-revocation/host/program-signing.mjs draft-policy /path/to/issuer.pub.pem development
   ```

   Use `production` instead of `development` only for a production issuer.
3. The root holder signs the draft offline. The signed bytes are
   `galerina.program-certificate-policy.sig.v1`, followed by one zero byte,
   followed by the canonical JSON of `unsignedPolicy`. Both Ed25519 and
   ML-DSA-65 signatures are required. Add them as `rootSignature`:

   ```json
   {
     "algorithm": "Ed25519+ML-DSA-65",
     "keyId": "<pinned root key id>",
     "ed25519Signature": "<base64>",
     "mlDsa65Signature": "<base64>"
   }
   ```

   Save the resulting policy as `governance/program-certificate-policy.json`.
   Also create `governance/program-certificate-required.json` containing
   `{"schema":"galerina-program-certificate-required/v1"}`, and commit both files.
   The project or the CLI installation must also contain the pinned trust anchor,
   the root public keys, and a signed `governance/revocations.json`.
4. Start the protected certificate service in the same directory:

   ```sh
   node /path/to/Galerina/packages/fungi/core/certificate-service/host/cli.mjs serve --root .
   ```

   The issuer key must already be stored by that service. See
   [the protected certificate service](../certificate-service/README.md) for
   setup and combined approval. Developers on the same account connect
   automatically through authenticated default callers.
   For initial activation, the [two-step activation procedure](../certificate-service/README.md#two-step-activation)
   replaces these manual steps. After activation, the CLI starts the service
   automatically when a certificate is requested.
   The older `program-signing.mjs serve` command is disabled, and clients never
   fall back to it.

A project with its own `governance/` directory uses that directory. A project
without one uses the CLI installation's public trust files when that installation
has a program delegation.

To revoke an issuer or a program key, add its 16-hex key ID to the signed
revocation registry through the offline root process.

## Verification

```sh
node galerina.mjs check packages/fungi/core/governance-revocation/src/governance_revocation.fungi --strict-types --strict-governance
node packages/fungi/core/governance-revocation/wasm/build-wasm.mjs
node --test --test-concurrency=1 packages/fungi/core/governance-revocation/tests/governance-revocation.test.mjs
node galerina.mjs test packages/fungi/core/governance-revocation/src/governance_revocation.fungi --mutations
```
