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
This signature is not a persistent trusted artifact, so `galerina verify` and
`--signed-artifact` refuse it. Every other profile refuses to create or run such
a program.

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

## Remaining explicit build behavior

Explicit `galerina build` without a program delegation retains its existing
signing-key behavior only when a development or test profile is explicitly
selected. If `.env.galerina-signing` does not contain a signing key,
`provisionDevKey()` in `governance/key-lifecycle.mjs` generates an Ed25519 key,
writes its public key to `governance/signing-key-<id>.pub.pem`, and writes the
private key as base64-encoded plaintext to `.env.galerina-signing`. The write is
not exclusive, so it can overwrite an existing file. Later explicit builds reuse
that file. Automatic `galerina run` does not use this path.

The next slice should move this explicit build path to the delegated certificate
service or to protected, non-overwriting key storage. Default, production, and
unknown profiles do not auto-provision this key and do not trust it.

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
4. Configure the protected service manager to start the following command in the
   same directory and to supply the issuer private key on standard input:

   ```sh
   node /path/to/Galerina/packages/fungi/core/governance-revocation/host/program-signing.mjs serve
   ```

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
