# Memory owner authority

RD-3579 applies when the host consumes an allocation generation. The trusted
host creates a private `createAccessPort()` and passes it as the fifth argument
to `createOwner`. Keep the port with the host. The public handle, owner and
decision report cannot issue a grant. Calling `consume(request)` without
independent evidence withholds access, including on a legacy four-argument
owner. A decoded stale handle still takes the refusal journal path.

For each operation the host calls `port.decide(owner, request, facts)` with
fresh facts from the authorised source. The exact owner, allocation,
generation and operation must match. Only own, enumerable data fields
containing signed 32-bit integers are accepted. Supply `grant`, `complete`,
`current`, `authoritative`, `applicable` and `effectAuth` as internal K3 codes.
Treat each observation as request-specific. Never expose the port to an
untrusted requester.

The .fungi policy evaluates the grant and independent effect authority.
An absent grant on a complete, applicable, current and authoritative list
gives DENY. An unusable list gives UNKNOWN. Only a valid grant with positive
effect authority and positive memory checks can advance the generation.
Both DENY and UNKNOWN exit with -1. Recheck the journal before advancing.
The report contains only entitlement, permission, memory, exit and reason.
It carries no lease or reusable authority.

The synthetic tests observe generation changes as the effect. They make no
external call. The private port separates callers within a trusted host.
It cannot authenticate an external ACL provider, enforce process isolation,
prove durable epochs or secure the host against arbitrary code in the same
process. Those claims remain open. The older grant authenticator checks a
presented artifact. Its packed success alone supplies no entitlement.

Rebuild and compare the independent module with
`node packages/fungi/memory/wasm/access.mjs`. The original owner module
and its integrity pin remain unchanged. Run
`node --test packages/fungi/memory/tests/owner/owner.test.mjs`
to check evidence, effects, the exact-domain grid and altered policies.
Deployment remains on hold.
