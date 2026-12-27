# Generic hardware evidence

> This first part is not yet connected to the execution supervisor, and it does
> not yet capture live Windows HWiNFO snapshots. It does not enable production
> execution.

Slice 74 provides a read-only, model-independent hardware evidence interface.
Normalized readings use `galerina-hardware-evidence/v2`. Unavailable measurements
are `-128`. The pure policy in `src/generic_hardware_evidence.fungi` returns
K3: +1 allow, 0 unknown, -1 deny.

## Discovery

- Linux: discovers CPUs and GPUs through read-only sysfs hwmon, thermal zones,
  DRM and powercap files. This includes x86 and ARM CPUs and GPUs from different
  vendors when the kernel exposes the required sensors.
- Windows: includes a bounded parser and adapter for HWiNFO shared-memory
  snapshots. The production entry point does not yet capture those snapshots.
- Windows in the current production entry point, macOS, and other platforms
  without a working adapter: reports only the CPU from the operating system,
  with unknown measurements. These fallback paths do not discover GPUs.

Missing sensors are never replaced with safe values. HWiNFO shared memory does
not authenticate its producer. No adapter changes clocks, fans, power limits or
firmware.

The generic policy retains a 15°C margin below the reported device temperature
limit, a CPU ceiling of 85°C, CPU power below 61 W, CPU utilization at most 50%,
GPU hold at 70°C, GPU power below 105 W and GPU utilization at most 65%.
Power must also be below 65% of the reported power limit. Evidence older than
1000 ms is refused. After a refusal, a CPU must cool to 70°C and a GPU to 62°C
before a new safe reading releases the hold.

## Certificates

The existing pinned root in `governance/trust-anchor.json` must sign a dedicated
certificate policy with both Ed25519 and ML-DSA-65. The policy authorizes one
separate issuer only for `hardware-sensor-certificates.issue`, for at most
90 days. Existing governance keys, including registry and root keys, cannot be
used as this issuer. The existing registry delegation is not accepted.

The issuer signs certificates for individual devices, limited to
`hardware-evidence.sign` and at most five minutes. The sensor service creates
a separate Ed25519 key in memory for each discovered device and renews it
automatically after normal expiry. Revoked certificates are not automatically
renewed. Closing the service revokes its certificates within that service and
discards its keys.

Every issuance and verification reloads the strict signed revocation snapshot
through `loadTrustedRevocationSnapshot()`. Policy rollback is detected within
the lifetime of one authority instance. Individual certificate revocation is
local to that instance; revoking an issuer or sensor key through the signed
governance registry applies to every verifier.

Production uses only the repository containing this module. It accepts no
caller-provided trust root, clock, issuer or adapter. The injectable modules
support isolated tests and are not a security boundary against code that can
modify or directly execute repository files.

## Activation status

This first slice is inactive for production admission. No certificate policy is
installed and no protected issuer custody is provisioned. The production service
still discovers hardware and creates temporary in-memory keys, but returns
unknown. The existing compute supervisor continues to use the legacy sensor
plugin; this package is not yet connected to execution dispatch.

To activate a future deployment:

1. Provision a dedicated issuer in a protected certificate service, with its
   private key in OS-protected storage outside the repository. Do not distribute
   that private key to developers.
2. Print an unsigned policy with
   `node packages/fungi/core/generic-hardware-evidence/host/index.mjs draft-policy <issuer.pub.pem>`.
3. Phillip reviews it and signs the bytes
   `galerina.certificate-policy.sig.v1`, followed by one zero byte and the
   canonical JSON of the policy (object keys sorted recursively, no whitespace),
   using both offline root algorithms. The signed document is the same policy
   plus `rootSignature`, stored at
   `packages/fungi/core/generic-hardware-evidence/certificate-policy.json`.
4. Connect the protected issuer and qualify the sensor providers before wiring
   the generic service into dispatch.

Run `node packages/fungi/core/generic-hardware-evidence/host/index.mjs status`
to inspect discovery and certificate status.

## Verification

```sh
node galerina.mjs check packages/fungi/core/generic-hardware-evidence/src/generic_hardware_evidence.fungi --strict-types --strict-governance
node packages/fungi/core/generic-hardware-evidence/wasm/build-wasm.mjs
node --test --test-concurrency=1 packages/fungi/core/generic-hardware-evidence/tests/generic-hardware-evidence.test.mjs
```

DEPLOYMENT HOLD, Step Y and Step Z remain in force.
