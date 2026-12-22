# Reservation and backing of secret memory

This is a zero-data diagnostic path. Deployment stays on hold. Step Z remains closed.

The owner takes a byte count. Only the trusted controller has a port. It supplies a measured page size, an application ceiling, the applicable limit, an upper bound for other consumers of that identity, a slot cap and fresh evidence. Use one private ledger for the entire participating group. Reserve the other consumers' share first. Withhold if the controller cannot establish isolation or a bound on their use. The diagnostic supplies synthetic owner evidence. It does not attest to every other process on a production host.

## Admission

1. Bind the operation to its epoch, allocation and current generation. The request cannot set the charge, bytes in use, ceiling, active count or slot limit. Reject unsafe counts before conversion to a WebAssembly integer.
2. Require the RD-3579 entitlement and independent effect permission. The owner verifies its refusal journal before issuing a ticket. The profile has a maximum lifetime of one minute. An expired or uncertain profile cannot admit more work.
3. The compiled policy in `packages/fungi/memory/src/owner-budget.fungi` rounds each individual request up to a 4096-byte page. The maximum representable rounded charge is 2147479552. The reviewed operating limit is 67108864 bytes. The policy calls `k3MemChunk` and the controller also requires the original linked owner decision. Only a positive result from both can issue a reservation. Unknown evidence remains 0 and the effect exits -1.
4. The storage adapter in `packages/fungi/memory/host/owner.mjs` makes a synchronous conditional insert. The epoch, byte total and slot count must still match. An identity can occur only once, even after release. A full database of 4096 records withholds new work. There is no automatic rollover.
5. A reservation permits no data access. Dispatch rechecks authority, generation, profile and ticket. The child accepts no payload. The controller verifies the source and executable digests, then runs the checked descriptor with a five-second timeout. A successful child must report the exact challenge, charge and identity for both backing and cleanup. A mapping alone has no effect.

## Profile expiry and rollback

The controller opens a window of at most 60,000 milliseconds. It samples a monotonic counter before taking the initial wall reading. Each later check supplies elapsed milliseconds from both readings to `ownerWindowK3` in `monotonic-time.fungi`. Both must stay within the original window. Repeated readings are permitted inside the window. Equality with the deadline is expired. The adapter also checks the counter at nanosecond precision before narrowing it. A regression, invalid reading or expiry ends that window permanently. The caller sees UNKNOWN evidence and exit -1. Reopening requires a fresh measurement and the existing recovery checks.

The controller checks the window inside the ledger transaction before commit and after recording dispatch, before the worker can start. A pending debit may still be cancelled once when dispatch never started. Once the dispatch transition has committed, a missing or stale acknowledgement leaves the debit held. Quarantine and non-exposure cancellation remain available to reduce risk. Read-only inspection of counts does not grant permission.

The diagnostic trusts the host clock sources and the initial measurement. This local elapsed counter cannot attest to a suspended machine, establish the age of a measurement before startup, or prove freshness across a simultaneous rollback of external state. Rebuild the separately pinned clock module with `node packages/fungi/memory/wasm/window.mjs`. The builder compares the bytes without writing a replacement. The controller cannot open a new window if the module is absent, truncated or has the wrong digest.

## Charge states

| State | Held | Permitted transition |
| --- | --- | --- |
| Pending, 1 | Yes | Dispatch once, or cancel by consuming the unissued ticket before any worker can start |
| Dispatched, 2 | Yes | Account for the backed pages after the worker responds, or quarantine |
| Live, 3 | Yes | Release after confirmed wipe, readback, unmap and close, or quarantine |
| Quarantined, 4 | Yes | No automatic release |
| Released, 5 | No | Terminal. Keep the identity to prevent replay. |

The diagnostic worker in `packages/fungi/core/memory-envelope/native/owner_worker.rs` independently checks the budget and pinned host profile, touches every page through VOK and requests explicit cleanup. The parent waits for both acknowledgements and normal exit before it records the two completion transitions. A failed child, missing acknowledgement or failed wipe keeps the debit. A new controller increments the persisted epoch in an exclusive write transaction, fences old tickets and quarantines every unfinished allocation. A missing recovery file withholds. No worker can supply a refund amount.

## Evidence and limits

Run `packages/fungi/memory/tests/owner/budget.test.mjs` with the Node test runner for synthetic checks. Invoking the same module directly with the pinned worker path on the reviewed WSL2 profile adds the real, zero-data child check. The separate fault-time control stays outside the application. The original Rust mapping assertion remains intact.

The ledger assumes a protected directory, trusted controller, correct external measurements and a single provisioned ledger identity. SQLite supplies serialisation and durability. It cannot prove the provenance of a replacement database or defend against an administrator who can rewrite the controller. Back up the last trusted epoch independently. Storage failure must stop the controller. Restart only against verified state. A quarantined charge requires separate evidence before anyone can reconcile it.

The raw Rust allocation entry and its store callers remain outside this host path. No standalone diagnostic output authorises a production operation. Full caller migration, durable external anchors and proof of independent cleanup after failure remain open.
