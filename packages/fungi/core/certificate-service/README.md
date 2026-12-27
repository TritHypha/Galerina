# Protected certificate service

Slice 80 provides the shared certificate helper's service manager. It keeps
three separate Ed25519 issuer keys:

| Purpose | Use |
|---|---|
| `hardware-sensor-certificates.issue` | Issue short-lived hardware sensor certificates |
| `program-certificates.issue` | Issue program signing certificates |
| `revocation-list.renew` | Renew revocation lists and add revocations |

The policy is in `src/certificate_service.fungi`, compiled to pinned,
zero-import WASM. Only K3 +1 allows an operation; 0 is unknown and -1 denies.

## Storage and access

- Windows stores each key encrypted with DPAPI for the current user. The
  encrypted data is bound to the state directory and entry name.
- Linux stores each key in the freedesktop Secret Service through the local
  D-Bus session bus. Creation uses `replace=false`.
- Other platforms, unavailable stores, locked stores, and damaged entries cause
  refusal. There is no plaintext fallback.
- Provisioning refuses to overwrite an existing key or reuse an existing state
  directory. If provisioning is interrupted, existing entries remain and must
  be reviewed by the administrator.
- Callers authenticate with their own Ed25519 key by signing a fresh challenge,
  the project identity, the purpose, and the request. Each caller is restricted
  to registered purposes. The service never returns an issuer private key.
- Every request checks the current root delegation before and after loading the
  issuer key. Missing, invalid, expired, revoked, or rolled-back delegations
  refuse the request.

The state directory must be outside the project and accessible only to the
service account. DPAPI and the Secret Service protect keys at rest; processes
running as the same operating-system account are not isolated from one another
by those stores. Run the service under a dedicated account where possible.
The default local endpoint is private to that account. Sharing it across
different accounts requires an administrator-provided operating-system access
configuration and is not enabled automatically.

## Automatic connections for the same account

Slice 81 connects the CLI's delegated program signing and both production
hardware evidence entry points to this protected service. Developers using the
same operating-system account do not need to configure a connection.

The administrator can initialize, provision, and start the default service
without specifying directories:

```sh
node packages/fungi/core/certificate-service/host/cli.mjs init --root .
node packages/fungi/core/certificate-service/host/cli.mjs provision --root .
node packages/fungi/core/certificate-service/host/cli.mjs serve --root .
```

The default directory is `.galerina-cs` in the account home reported by the
operating system. Its protected `s` subdirectory holds the service, and its
protected `c` subdirectory holds caller keys. Complete the combined offline
approval and install the first fresh revocation list as described below before
requesting certificates.

When the default service starts, it creates and registers two separate protected
caller keys: `local-program`, permitted only to request program certificates,
and `local-hardware`, permitted only to request hardware certificates.
Revocation renewal is not granted automatically. Restarting the service reuses
these keys, preserves disabled callers, and refuses to replace missing keys.
Every request still signs a fresh service challenge.

Explicit connections remain optional. Save one with:

```sh
node packages/fungi/core/certificate-service/host/cli.mjs connect --root . --purpose program --state D:/galerina-cs --caller-state D:/galerina-caller --caller developer
```

Use `--purpose hardware` or `--purpose revocation` for the other purposes.
Program signing also accepts the three environment variables listed in step 9.
Hardware production connections ignore those environment variables. An explicit
connection that fails, is incomplete, or conflicts with another explicit setting
refuses the request; it does not switch to the default connection.

The older unauthenticated `program-signing.mjs serve` command and
`startProgramCertificateServer()` are disabled. Both direct users to this
service. No client falls back to the older service.

## Two-step activation

Slice 82 combines initial activation into two commands on the development
machine, with one offline approval between them. Run these from the Galerina
repository root.

1. Prepare the protected issuer keys and export the approval request:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs setup --root .
   ```

   This creates or reuses the default protected directories, prepares three
   separate issuer keys and the two default caller keys, and writes
   `galerina-approval-request.json` in the account home directory. The program
   issuer defaults to the `production` audience. Delegations last 30 days by
   default. Optional settings are `--audience development`, `--days <1-90>`,
   `--out <file-outside-repository>`, and `--state <absolute-service-directory>`.
   Repeating the command reuses existing keys and the same request. If the
   request expires before activation begins, repeating setup exports a new
   request using the same keys.

2. Copy that request and the standalone
   `packages/fungi/core/certificate-service/host/offline-sign.mjs` script to the
   offline machine. The script needs Node.js 24 with ML-DSA-65 support and uses
   no network. Review the request:

   ```sh
   node offline-sign.mjs review galerina-approval-request.json
   ```

   Check every issuer, purpose, audience, expiry date, and existing revocation.
   Compare the request SHA-256 with the value printed by setup. Then sign:

   ```sh
   node offline-sign.mjs sign galerina-approval-request.json <offline-root-ed25519-key> <offline-root-mldsa65-key> galerina-approval.json
   ```

   Type `approve` when prompted. The script reads both root keys only after
   confirmation and writes one approval file containing only public data and
   signatures. It does not overwrite an existing output file.

   If the offline root keys are encrypted, or if you prefer OpenSSL, extract
   the signing bytes and sign them separately:

   ```sh
   node offline-sign.mjs extract galerina-approval-request.json approval.signbytes
   openssl pkeyutl -sign -rawin -inkey <offline-root-ed25519-key> -in approval.signbytes -out approval.ed25519.sig
   openssl pkeyutl -sign -rawin -inkey <offline-root-mldsa65-key> -in approval.signbytes -out approval.mldsa65.sig
   ```

3. Copy only `galerina-approval.json` back to the account home directory on the
   development machine, then activate:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs activate --root .
   ```

   Use `--approval <file>` for a different location. For the OpenSSL alternative,
   use `activate --root . --ed25519 <file> --mldsa <file>`.
   Activation verifies both root signatures before installing anything. It
   installs the three delegations and the program-delegation requirement,
   creates the first fresh version 2 revocation list while preserving existing
   revocations, and records the revocation checkpoint. It refuses to replace
   conflicting delegations. If interrupted, run the same command again.
   No trust anchor is changed.

After activation, the CLI starts the local protected service automatically when
a program or hardware certificate is requested and the service is not running.
Concurrent clients share one service. An automatically started service exits
after ten minutes without connections, and the next request starts it again.
An invalid authentication response or a service for another project causes
refusal. No operating-system service is installed.

The activated governance files are local changes. Review and commit them only
when the deployment holds allow it.

## Manual activation steps retained for existing installations

Nothing in this change creates production keys, signs governance files, changes
trust anchors, or installs or starts a persistent service. Activation requires
the following explicit administrator actions.

Run commands from the Galerina repository root. The examples use Windows paths;
on Linux use equivalent absolute paths. Keep Linux state paths short enough for
the local socket, such as `/home/<service-user>/galerina-cs`.

1. Initialize separate protected directories for the service and for the caller:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs init --root . --state D:/galerina-cs
   node packages/fungi/core/certificate-service/host/cli.mjs init --root . --state D:/galerina-caller
   ```

2. Generate the three issuer keys and export only their public keys to an
   existing output directory outside the repository:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs provision --root . --state D:/galerina-cs
   node packages/fungi/core/certificate-service/host/cli.mjs public --root . --state D:/galerina-cs --out-dir D:/galerina-approval
   ```

3. Create a caller authentication key. Save the printed `publicKeyPem` to a
   public PEM file, then register that caller for only the purposes it needs.
   Repeat for each caller:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs caller-create --caller-state D:/galerina-caller --caller developer
   node packages/fungi/core/certificate-service/host/cli.mjs caller-register --root . --state D:/galerina-cs --caller developer --public D:/galerina-approval/developer.pub.pem --purpose program
   ```

   Use `--purpose hardware`, `--purpose program`, or `--purpose revocation`.
   Disable a caller with `caller-disable --root . --state D:/galerina-cs --caller developer`.

4. Draft one combined approval for all three issuers:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs draft-approval --root . --state D:/galerina-cs --audience production --days 30 --out D:/galerina-approval/approval.draft.json
   node packages/fungi/core/certificate-service/host/cli.mjs approval-bytes --root . --draft D:/galerina-approval/approval.draft.json --out D:/galerina-approval/approval.signbytes
   ```

   Use `--audience development` for a development program issuer. The default
   lifetime is 30 days and the maximum is 90.

5. Transfer the draft and signing bytes to the offline machine. Review all three
   issuer public keys, purposes, audiences, lifetimes, and baseline revocations.
   The signed bytes are `galerina.certificate-service-approval.sig.v1`, one zero
   byte, and the canonical JSON of `approval`, with object keys sorted and no
   whitespace. Each manifest digest is the SHA-256 of the corresponding canonical unsigned delegation.
   If Galerina is available on the offline machine, run the same
   `approval-bytes` command there with a different output filename and compare
   the two files before signing.

   In one offline approval, sign those bytes with both existing root keys:

   ```sh
   openssl pkeyutl -sign -rawin -inkey <offline-root-ed25519-key> -in approval.signbytes -out approval.ed25519.sig
   openssl pkeyutl -sign -rawin -inkey <offline-root-mldsa65-key> -in approval.signbytes -out approval.mldsa65.sig
   ```

6. Return only the two raw signatures and attach them:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs attach-approval --root . --draft D:/galerina-approval/approval.draft.json --ed25519 D:/galerina-approval/approval.ed25519.sig --mldsa D:/galerina-approval/approval.mldsa65.sig --out-dir D:/galerina-approval
   ```

   Review and install the resulting files:

   | Output | Destination |
   |---|---|
   | `hardware.signed.json` | `packages/fungi/core/generic-hardware-evidence/certificate-policy.json` |
   | `program.signed.json` | `governance/program-certificate-policy.json` |
   | `revocation.signed.json` | `governance/revocation-renewal-delegation.json` |

   Also create `governance/program-certificate-required.json` with
   `{"schema":"galerina-program-certificate-required/v1"}`.
   No trust-anchor change is needed.

7. Start the service in the foreground under the service account:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs serve --root . --state D:/galerina-cs
   ```

   Installing it as a persistent operating-system service is a separate
   administrator decision. Stop any previously started unauthenticated
   `program-signing.mjs serve` process; that older entry point is now disabled.

8. Request the first revocation list using a caller permitted to renew
   revocations. Create `D:/galerina-approval/renew.json` containing `{}`:

   ```sh
   node packages/fungi/core/certificate-service/host/cli.mjs request --root . --state D:/galerina-cs --caller-state D:/galerina-caller --caller renewer --purpose revocation --payload D:/galerina-approval/renew.json --out D:/galerina-approval/renewal.json
   ```

   Install the returned `revocations` object as `governance/revocations.json`.
   Hardware and program certificate requests require this fresh version 2 list.
   The service returns signed lists without changing governance files itself.

9. Developers on the same account connect automatically to the default service.
   For a custom service, optionally save an explicit connection with `connect`,
   or configure developer builds by setting these non-secret environment variables:

   - `GALERINA_CERTIFICATE_SERVICE_DIR=D:/galerina-cs`
   - `GALERINA_CERTIFICATE_CALLER_DIR=D:/galerina-caller`
   - `GALERINA_CERTIFICATE_CALLER=developer`

   If any of these is set, incomplete configuration or service failure refuses
   signing; the client does not fall back to the older program service or to
   another protected connection.

Before the delegations expire, repeat the combined approval. Existing
individually signed delegations remain supported. To revoke a renewal issuer,
use the independent root denial procedure in
`../revocation-freshness/README.md`.

## Verification

```sh
node packages/fungi/core/certificate-service/wasm/build-wasm.mjs
node galerina.mjs check packages/fungi/core/certificate-service/src/certificate_service.fungi --strict-types --strict-governance
node --test --test-concurrency=1 packages/fungi/core/certificate-service/tests/certificate-service.test.mjs packages/fungi/core/certificate-service/tests/protected-routing.test.mjs packages/fungi/core/certificate-service/tests/setup.test.mjs
node galerina.mjs test packages/fungi/core/certificate-service/src/certificate_service.fungi --mutations
```
