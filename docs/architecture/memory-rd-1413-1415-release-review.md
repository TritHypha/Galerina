# Protected operation review for RD-1413, RD-1414 and RD-1415

## Scope

The [roadmap](../ROADMAP.md#memory-completion-plan) requires one operation to cross three boundaries in order. The [memory integration ledger](../../governance/status-ledger.json) records them together under `MEMORY-SECURITY-INTEGRATION`. The [split gate](../TODO.md#rd-141314141415-split-gate--2026-10-27) limits the historical S11 result at `697f6eb5b` to Step Y compatibility evidence. Use `POST /auth/verify` for the synthetic rehearsal. Deployment remains on hold and Step Z stays closed.

| Boundary | What the current diagnostic checks | Evidence still needed for the application |
| --- | --- | --- |
| RD-1413 incoming access | The owner checks entitlement and independent effect permission before reserving pages under a measured ceiling. The new comparison also varies the caller, object version and provider evidence. | Bind the authenticated caller and the exact operation, object, version and provider grant. Prove refusal before the provider sees an invalid request, including duplicate decoded names. |
| RD-1414 ownership and cleanup | Check owner identity, generation, reservation, cancellation, wipe, readback, unmap and close. Quarantine uncertain charges. | Prove custody of each actual copy, including derived values, with target-specific isolation, erasure and restart evidence. |
| RD-1415 output and recovery | The linked owner combines commit, retry, custody, binding, cleanup and restart through `ownerReleaseK3`. The new comparison requires separate release authority, recipient, validity and unused-attempt evidence. | Check permitted output and destination at the commit point. Order revocation against the commit. Bind durable receipts and reconcile uncertain delivery without replay. Verify storage version and publication recovery separately. |

A memory refund cannot authorise output. The synthetic inputs represent observations. They cannot establish that a real caller, recipient or device is trustworthy. A positive review result only records what the comparison would accept. SLIDE owns production admission and the one-use lease. VOK checks results off-build. Lyth-Weaver can provide evidence and cannot issue a grant.

## Consumer-owned copies and M05

The roadmap's [target evidence](../ROADMAP.md#memory-completion-plan) and [M05](../TODO.md#L62) require an account of each copy. The [integration ledger](../../governance/status-ledger.json#L48) keeps all three boundaries on hold. The private KB metadata lookup reported STALE. I checked the named records directly for the research history. They supply no permission to release data.

| Research record | Decision to carry into the operation |
| --- | --- |
| RD-1374 lines 14–22, 25 September | A view of the same bytes observes their wipe. An independent copy can outlive it. This older experiment concerns the optional WebAssembly route. |
| RD-1413 lines 55 and 336–340, O12 | Record the provider's lifetime and distinguish shared storage from simultaneous temporary allocations. Treat an unobservable external copy as UNKNOWN. |
| RD-1414 lines 47–49 and 83 | The callback examples include a retained clone and a decoded string. Refusing a request later cannot revoke an earlier handoff. |
| RD-1947 lines 57, 116 and 365, 18 October | Account for backing storage independently of handles. Block new access and wait for readers to finish before wiping. Bind each observation to the right generation and range. |
| RD-1414 lines 509–519 and 530–534, 21 October | KG-08 keeps unresolved host custody UNKNOWN. CP3 records each charge and its one permitted release. The lease must close on each exit. |
| RD-1414 lines 548–560, 26 October | SLIDE must enforce the production rules. The historical check at `697f6eb5b` reached Step Y only. Rust/VOK supplies independent verification. |

In the local owner, `k3LifeM05Custody` checks the declared amount against both the supplied copy limit and the exact byte count of the reservation. The [owner](../../packages/fungi/memory/host/owner-access.md#check-copy-size-before-charging-the-ledger) combines both verdicts before any debit. The tracker and supporting evidence still come from the request. It cannot discover a copy someone else created. The previous verification-only Rust counterexample `secret_arena_owned_copy_survives_arena_cleanup` retained a synthetic byte after the original was clean. It is a successful reproduction of the custody gap.

The separate SLIDE reference test `v2d-lease-evidence.test.mjs` now checks copies delivered by structured clone or transfer and a worker reporting close while a tracked copy remains readable. It rechecks a known location after worker exit. The worker has no output authority. Of twelve synthetic observations, three confirm a violation, eight lack cleanup proof and one verifies the two declared byte locations. All twelve withhold external release. This distinguishes proven failure, unresolved cleanup and the limited success of a local wipe.

For the product route, keep access inside a named operation using an opaque handle. A necessary independent buffer needs its own bounded charge before copying, with subject, epoch, allocation, generation, recipient, extent and lifetime recorded. A view of the same backing needs a borrower record. Drain all borrowers, then verify wipe and retirement against each independent allocation. A known residual is DENY. Unknown custody stays UNKNOWN. Both exit −1, withhold output and keep unresolved capacity quarantined. Treat an intentional handoff as a separate RD-1415 decision before exposure. Releasing a page or clearing a known recipient buffer afterwards cannot cancel the handoff.

The actual provider, consumer inventory, runtime enforcement, external receipts and hardware assurance are outstanding. This evidence does not close M05 or authorise a live operation.

### Callback check on 22 December 2026

The 28 September RD-1414 custody review recorded a retained byte array and decoded string. Its observation about unchecked callback returns belongs to that older version. The 5 October transfer review also identified the boundary of the gate's wipe. The 22 October MB-06 decision in the Grok probe ledger (line 1562) requires delivery to stay unacknowledged after a handoff. See [the current callback](../../packages-ts/galerina-framework-app-kernel/src/secret-gate.ts#L440), [request finalisation](../../packages-ts/galerina-framework-app-kernel/src/kernel.ts#L1110) and [the post-handoff rule](../../packages/fungi/memory/src/secret-gate.fungi#L293).

The independent review compiled the two unchanged callback and lease sources in isolation. Both builds matched the local generated files. Seven synthetic cases ran twice. The test invoked the gate directly and separately called `noteUnknown` after consumer access. It did not exercise the whole request pipeline.

| Observation | Outcome |
| --- | --- |
| Name absent from the declared list | No provider call and no handoff. |
| Revocation during staging | The provider was called once. The consumer never ran. |
| Shared view | The original and the attached view read zero on return. |
| Independent clone | The clone retained both synthetic bytes. |
| Decoded text | The string retained the marker. Discarding a reference supplies no erasure evidence. |
| Transfer | The sender's buffer detached. The receiver retained both bytes. Detachment cannot prove erasure. |
| Consumer copied the bytes and returned a Promise | The current gate rejected the return. The clone was still readable. |

In all five cases that reached the consumer, the local lease first showed `released`. The separate status change recorded `delivery-unknown`. No test acknowledged delivery. The ability to refuse an invalid callback result cannot revoke earlier access. A protected operation should keep the bytes inside the owner and pass an opaque handle or an approved bounded result. Each permitted external handoff needs independent RD-1415 authority before exposure.

The [charge calculation check](memory-recovery-and-pin-review-2026-12-21.md#verify-the-charge-calculation-before-restart) covers a different question. It verifies recorded capacity during recovery. It cannot enumerate every buffer created by consumer code. RD-2363, dated 4 December, also distinguishes a callback that retains reachable data past its useful life from an unreachable allocation. Counting registrations and removals can help investigate retention. These counts alone cannot prove erasure.

### Separate unresolved copy charges on 22 December 2026

The [controller](../../packages/fungi/memory/host/owner-access.md#surrender-a-pending-copy-reservation)
can now withhold a separately reserved charge when its private caller
reports unresolved custody. A positive residual count is evidence against
cleanup. Even an observed count of zero does not prove erasure. The
report withdraws the original pending ticket before attempting to record
quarantine. The stored row binds the charge to the original epoch,
allocation and generation. A failed write leaves the charge held and
requires independent recovery.

The [synthetic comparison](../../packages/fungi/memory/tests/owner/copy-quarantine.test.mjs)
uses independent diagnostic reservations of one and 4,097 bytes. An alias
reads zero after the original is wiped. A separate buffer retains a marker.
The owner keeps the second 8,192-byte page charge quarantined when the first
unused diagnostic reservation is cancelled and the controller restarts.
Neither ticket supplied a real payload. The original reservation can be
cancelled in this fixture because it never left the pending state and no
native handle was issued.

This is a refusal path for a known ticket. It cannot discover a clandestine
copy, bind a real consumer, retroactively invalidate an exposed value or
prove erasure. Persistent recipient and operation evidence, recovery of
unreported exposures and the legacy provider remain open. No authority
to deliver a copy or publish a result follows.

## Mixed refusal and uncertainty

In `packages/fungi/memory/src/owner-policy.fungi` the first pair in `ownerReleaseK3` returns early on UNKNOWN. For example, the six factors `0, 1, -1, 1, 1, 1` have unknown commit evidence and a proven custody refusal. The original returns 0 before it sees the refusal. Both outcomes withhold. The distinction matters for diagnosis and reconciliation.

The proposed `packages/fungi/memory/src/owner-release-review.fungi` folds all six internal trits before classifying the result. A proven DENY wins over an unavailable observation. Only six verified factors produce positive evidence. The separate twelve-factor comparison exercises the three boundaries above. Its explicit enforcement exit withholds every result except verified evidence. Inputs are internal trits. Wire decoding and caller authentication must take place separately.

The tests in `packages/fungi/memory/tests/owner/release-review.test.mjs` compare all 729 six-factor cases against the pinned binary and an independent expected result. In 195 cases UNKNOWN becomes DENY. No admission changes. The twelve-factor grid has 531,441 cases and exactly one all-positive row. It also checks malformed values, the final available page, failed readback, a wrong recipient and an uncertain or consumed attempt. Three altered policies test refusal precedence, the fallback exit and recipient binding.

## Limits and next decision

The comparison compiles in memory and checks that the original policy still builds byte for byte. It changes no pinned bytes, controller or production output path. The original diagnostic still reports the mixed cases as UNKNOWN. Integrating the correction would require separate review of a versioned policy, its link and the controller pin. Retain the original evidence. The known S10 result remains 106, indeterminate. No live request, real credential, signing, publication or output is part of this review.
