# Memory owner authority

## Verify the controller before opening storage

The host checks eight installed Galerina modules before it can open either
database or create an owner journal. They cover the owner, access, budget,
journal witness, class check, clock window, independent overruns and recovery evidence.
A controller with a damaged access module used
to advance the epoch and quarantine a live reservation before discovering
that it could not evaluate a grant.

Each module must be a regular file with one link and its expected size.
The host reads at most that size plus one byte from the checked descriptor.
It compares file identities and change times across the read and verifies
the pinned digest, WebAssembly validity and absence of imports before use.
A missing or unsuitable file leaves `policyEvidence` UNKNOWN (0). A
conflicting digest gives DENY (−1), even if another module is unavailable.
Both exit at −1 with reason `POLICY`. The memory decision remains UNKNOWN.
An unavailable controller issues no owner credentials or receipts. Its
public methods refuse without opening storage. In a separate controller
with verified modules the existing epoch and pending charge remain intact.

This checks the bytes loaded into the current process. A new controller
process must load and verify its own modules. Each operation still needs
fresh authorisation and journal evidence. Protect the installation and
the storage directory. Stop the host on an operating system I/O failure.
File checks alone do not protect a process from a compromised host.

Run `node --test packages/fungi/memory/tests/owner/bootstrap.test.mjs`
to replay missing, altered, linked and incorrectly sized modules using
isolated copies and synthetic reservations.

## Check the caller and the effect

RD-3579 applies when the host consumes an allocation generation. The trusted
host creates a private `createAccessPort(file, profile, previous)` and passes it as the fifth argument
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
The report identifies the decision and its reason. A successful reservation
also carries a single-use ticket. Dispatch requires new independent evidence.
A dispatch refusal with reason `AUTHORITY` keeps the current `entitlement`
and `permission` separate from `memory`. A confirmed missing grant is DENY.
Incomplete ACL evidence leaves both authority fields UNKNOWN. A valid grant
with an unknown effect gives ALLOW for entitlement and UNKNOWN for permission.
Missing or malformed request bindings supply neither verdict. These refusals
exit at −1 before the worker starts and keep the charge pending. A caller
can cancel that unused ticket once. A report cannot authorise another action.
See [the page budget](../../../../docs/architecture/memory-page-budget-2026-12-21.md)
for the byte and slot checks.

The controller stores its latest issued epoch and the identity, byte count,
record count, tail and digest of each journal in a separate issuer database.
Keep both databases in a directory protected from workers and journal writers.
Provision a fresh group with predecessor zero only once. Reopening requires
the last issued epoch and both databases. Old controllers and receipts lose
authority. Before writing a refusal the issuer records `WRITING`. Only a
verified append, flush and external record readback can restore `SEALED`.
An unfinished write blocks the entire group, even if no bytes reached the
file. Earlier issuers without this state also withhold on restart. Stop the
controller if storage fails. Preserve both databases and all journals for
[independent review](../../../../docs/architecture/memory-recovery-and-pin-review-2026-12-21.md).

Both protected files must also carry the same current proof of the two
identities, epochs, limits, journal state, registrations and charges.
The host checks this before a restart and under a write lock for each
change. An incomplete update cannot issue a ticket. Keep legacy files
without the proof for review. Never fill the gap by trusting the newer file.
The host checks the declared layout of each database on restart and again
while running. Missing evidence withholds as UNKNOWN. A conflicting definition
gives DENY. The host counts all outstanding charges directly for inspection
and for the conditional debit. Preserve an incompatible pair for review.
These observations do not attest to the erasure of a consumer's own copy.

## Detect a coordinated rollback in the same loaded controller module

Two matching databases can both be old. After a successful commit, the
host retains the issued epoch and the digest of the committed pair by
budget file identity. It keeps no payload, journal path or ticket in this
record. Closing a port keeps the record. A failed transaction cannot
publish its proposed digest.

The [Galerina lifecycle rules](../../core/memory-lifecycle/src/memory_lifecycle.fungi)
limit this module to 4,096 distinct budget identities (M18). Opening a
new one at capacity withholds before file creation. Existing records stay
in place. A live port checks M16 and compares a fresh digest with both
stores and the retained digest. [The witness flows](../src/owner-witness.fungi)
preserve DENY for divergence and UNKNOWN for missing evidence. Both exit
at −1 and stop the session. Restoring good bytes cannot revive it.

On reopen, the same epoch needs the same digest. A lower epoch fails.
A forward epoch from another controller must pass the Galerina generation
comparison and all existing predecessor, storage and journal checks.
The [rollback tests](../tests/owner/live-ledger.test.mjs) also cover
recovery after restoring the latest pair and journal.

The in-memory observation covers only commits seen by this module. The
controller also requires a separate record at the ledger path with
`.recovery` appended. Provisioning creates it exclusively alongside a new
pair. Reopening never creates a missing record.

The fixed 132-byte record binds the issued epoch, committed pair digest,
and all three file identities. Its digest includes charges, registrations,
journal state and anchors through the existing pair proof. A different file
identity, a conflicting digest or a stale epoch withholds with DENY.
Missing evidence withholds as UNKNOWN. Only positive evidence reaches the
[Galerina recovery rule](../src/owner-recovery.fungi) and its separate exit.

The controller holds the SQLite transaction across validation, record
publication, flush, readback and pair commit. The record is published first.
A crash between publication and commit produces conflicting evidence and
withholds. The host never rolls back the record automatically or adopts a
new value from a caller. The live controller checks it before each change.
Keep all three files and journals intact after any failure.

This requires the operator to protect the recovery record from the pair's
writers and backups. Its checksum detects accidental changes and identity
substitution. It cannot authenticate an authorised writer or detect an
in-place rollback of the pair and recovery record together. A test proves
that complete rollback still repeats an epoch. Durable independent epoch
issuance and authenticated recovery remain open. Keep production recovery
on hold.

## One unsettled reservation per allocation

The owner still checks the exact epoch, allocation and generation. A newer
generation alone cannot prove the previous ticket was settled. During the
same transaction as the debit, the host counts outstanding rows for this
allocation in the protected ledger, including older epochs. Pending, issued,
live and quarantined rows count. Only a verified release stops counting.

The [Galerina M09 rule](../../core/memory-lifecycle/src/memory_lifecycle.fungi)
checks both the declared lease count and the independent observation. A
positive count is DENY. A missing or invalid measurement alone is UNKNOWN.
Both exit at −1. No new ticket is issued and the generation stays unchanged.
The first ticket keeps its existing rights and still needs fresh authority
at dispatch. Cancelling an unused ticket once or proving release makes room
for a later generation.

Treat an allocation number as reserved within this ledger across restarts
while any old charge remains unresolved. A separate allocation can use spare
capacity. A new epoch cannot clear quarantine. These limits apply to a single
protected pair of databases. They do not identify an external allocation in
another ledger. The [owner tests](../tests/owner/budget.test.mjs) exercise
overlap, independent release, bad measurements and recovery.

## Check copy size before charging the ledger

For RD-1414, one ticket covers at most the exact number of bytes requested.
The [M05 rule](../../core/memory-lifecycle/src/memory_lifecycle.fungi)
checks the declared copy limit `maxCopy` during admission. The owner calls
the same rule with the reservation's `bytes` as a second limit and combines
both results with `k3LifeAnd`. Both checks use the same snapshot of
`tracked`, `amount` and `evidence`. Neither limit can relax the other.

With a 4,096-byte page, a one-byte reservation can cover one declared
byte. A two-byte copy fails even when `maxCopy` is two. A 4,097-byte
reservation costs 8,192 bytes and still covers at most 4,097 bytes.
A confirmed excess with valid evidence gives DENY. Insufficient evidence
alone gives UNKNOWN. Both exit at −1 without a ticket, a new charge or
a generation change. An earlier ticket keeps its charge.

This check bounds a declaration. It cannot verify the caller's report of
tracking or discover an independent copy. Before creating another buffer,
account for it separately and establish who can verify its cleanup.
Wiping the source alone leaves that obligation open. See the
[release review](../../../../docs/architecture/memory-rd-1413-1415-release-review.md)
and the [reservation tests](../tests/owner/custody-extent.test.mjs).

## Preserve an independent M05 or M08 refusal

An unknown tracking flag cannot hide a measured two-byte copy against a
one-byte reservation. Similarly, missing handle information cannot hide
a known excess of retained bytes. The reverse is also true.

When the combined admission and extent result is UNKNOWN, the owner passes
the same snapshot to [the Galerina check](../src/owner-overrun.fungi).
It compares the copy against its exact reservation and declared limit,
then considers retained bytes and handles against their respective limits.
Any confirmed excess gives DENY. Each comparison needs a positive limit
and fresh evidence. Without a proven excess the original UNKNOWN remains.
Both paths exit at −1 before insertion. This observation can never grant
a ticket or alter an existing charge.

The owner still depends on accurate input observations. An unreported copy
remains outside its view. Use [the overrun tests](../tests/owner/overrun.test.mjs)
to check mixed evidence and `node packages/fungi/memory/wasm/overrun.mjs`
to compare an independent build with the installed module.

## Surrender a pending copy reservation

Only the trusted controller holding the private port and original ticket can
call `reportUnresolvedCopy(port, ticket, residualBytes)`. Use it as soon as
the controller cannot establish custody of a separately budgeted copy.
Make the report before normal cancellation or dispatch. Never cancel a
possibly exposed reservation as unused.

The call can only withhold. It revokes the ticket and records quarantine
against the original reservation, including its entire rounded charge.
The [Galerina lifecycle rules](../../core/memory-lifecycle/src/memory_lifecycle.fungi)
check M07 for residual bytes and M14 for erasure. The report supplies no
erasure proof. A measured positive Int32 count is DENY. Zero, absent or
invalid observations alone leave custody UNKNOWN. Both exit at −1. The
count cannot resize a charge, identify a different allocation, release
bytes or attest that a consumer is clean.

A successful transition reports `QUARANTINED`. A storage failure can
instead report `HELD`. Preserve the records for independent recovery.
Neither outcome permits a retry or refund. No report can quarantine an
unrelated ticket or retroactively undo a completed release. The ledger
persists the charge and state. The caller must preserve the returned
reason and evidence separately without payloads.

This does not track unreported buffers or make exposure safe. Keep the
data within its named operation. If another allocation is necessary, charge
it independently before any copy and track its own cleanup. The reference
test uses synthetic bytes outside the controller and never invokes a real
provider. See [the copy quarantine cases](../tests/owner/copy-quarantine.test.mjs).

## Stop after a failed storage check

The budget and issuer databases must each remain a regular file with a
single link, a known identity and a size of 1 byte to 16 MiB. Only creation
accepts empty files. On Linux the controller also requires the current
user and mode 0600 with no special bits. The Windows tests exercise the
ledger protocol in a private test directory. They supply no evidence of
equivalent access control on Windows.

A failed check of either database stops the entire live controller.
Missing evidence leaves memory UNKNOWN (0). Confirmed proof divergence
gives DENY (−1). Both exit at −1. The controller retains the first failure
and withholds all further reservations, dispatches and refunds. Even a
valid worker reply cannot restore authority. Leave outstanding charges in
place. Restoring the old proof or permissions does not restart the session.

Close the controller and preserve the files for review. A new controller
must verify both stores, the predecessor epoch and every registered journal
before it can advance the epoch. It quarantines outstanding charges. An
old ticket cannot release them. These checks cover observed failures.
They cannot detect a change reversed between observations.

Run `node --test packages/fungi/memory/tests/owner/live-ledger.test.mjs`
on Windows and Linux for the two stores, rollback controls and simulated
worker replies. Linux also exercises permission changes.

## Distinguish a journal failure

A live reservation, dispatch and completed release require every registered
journal to match, including journals from earlier epochs. If one disappears
or diverges, preserve the group and stop issuing work. A restored path alone
cannot reopen the session. Totals remain diagnostic. The controller may
cancel an unused ticket once or quarantine an outstanding charge while both
protected stores still agree. See the
[live checks](../../../../docs/architecture/memory-recovery-and-pin-review-2026-12-21.md#check-every-registered-journal-during-live-work).

The tests observe generation changes, debits and isolated zero-data workers.
The private port separates callers within a trusted host. It cannot authenticate
an external ACL provider, enforce process isolation or detect an administrator
rolling back all protected storage. Those claims remain open.
The older grant authenticator checks a
presented artifact. Its packed success alone supplies no entitlement.

Rebuild and compare the independent module with
`node packages/fungi/memory/wasm/access.mjs`. The original owner module
and its integrity pin remain unchanged. Run
`node --test packages/fungi/memory/tests/owner/owner.test.mjs`
to check evidence, effects, the exact-domain grid and altered policies.
Deployment remains on hold.

## Compare a pending reservation with a reference computation

M03 provides a one-use observation for a private controller. This is a
reference check. It issues no grant and changes no charge. Keep the port
and both observations inside the controller.

1. Call `beginReservationReview(port, ticket)` before the comparison.
   Continue only on exit 1. Keep the exact frozen observation, which
   describes the pending ticket’s epoch, allocation, generation, byte
   extent, requested step count and operation. The owner’s public handle
   already points at the next generation.
2. Carry out the independent work without a database lock. The owner
   can still cancel or dispatch the ticket with its own authority.
3. Call `finishReservationReview(port, ticket, observation)` using those
   same objects. The controller consumes that observation even if the
   final read is inconclusive. A second comparison on that ticket is
   withheld. A copy, replacement ticket or different issuer cannot
   complete the original observation.

Each read takes the ledger lock and rechecks the storage pair, journal
set, owner, window and exact pending row. Galerina compares the recorded
identity with the private ticket using `ownerIdentityK3`. Local UNKNOWN
is 0. Both UNKNOWN and DENY exit at −1. No storage transaction spans a
wait. Cancellation and worker settlement invalidate the observation.
An interrupted review can never serve as evidence for a later request.
An outstanding ticket still requires the normal cleanup procedure.

Run the fixed reference comparison from the Galerina root with the
prepared compiler, Node 24 and the two sibling repositories present.

```powershell
node packages/fungi/memory/verification/scalar-reservation.mjs
```

This verification script joins one fresh SLIDE scalar receipt and its
Lyth binding to one comparison interval. Galerina makes two decisions in
`packages/fungi/core/memory-lifecycle/src/`.

1. Before SLIDE starts, `reservation-start.fungi` requires a pending
   comparison for version 1, operation 0, 65,536 bytes and eight steps.
   It checks evidence for the source, checked artifact and resource ceiling.
   A known refusal wins over missing evidence. Local UNKNOWN is zero.
   Only positive evidence and separate positive permission for this
   invocation can start the comparison. Permission is synthetic in this
   test. All other cases exit at −1 without starting the route.
2. After SLIDE returns, `reservation-review.fungi` checks the results
   against the current reservation. A replaced reservation or an
   uncertain restart exits at −1. Neither decision grants worker access.

Finishing the comparison consumes its single attempt, even on refusal.
The reservation remains charged until explicitly cancelled or otherwise
resolved. The test cancels unused tickets and checks that the restarted
reservation stays quarantined. The step count describes the admitted request.
The durable row stores the byte extent and charge. The lifecycle and ledger
tests run independently of these sibling projects.

The signed interface represents UNKNOWN as −128. A bare wire zero is
invalid. A positive result records an observation at a point in time.
The sibling receipts themselves still carry no owner identity. A later
effect requires independent current authority. This check cannot establish
production custody, cross-process issuer trust or physical erasure.

## Count every retained reservation before inserting another

A cancelled reservation returns its page budget and keeps its history row.
The history has space for 4,096 records across all controller epochs. A
caller can declare a smaller limit for its own resources. Its declarations
cannot expand the controller's history.

Inside the debit transaction the host reads the count of all charge rows.
The existing Galerina rule `k3LifeM08Retention` checks the retained bytes
and the record count including the proposed ticket. The separate debit
checks space for the new mapping. The ledger still checks the insertion
limit and validates both proofs before committing.

At 4,096 existing records, Galerina returns DENY and the request exits −1
before insertion. An unavailable count or a changed observation with
room left retains UNKNOWN and exits −1. A known denial still takes
precedence. The record limit says nothing about the process's resident
memory, physical erasure or whether it is safe to retire old records.

Run the following synthetic observation in a disposable process. It keeps
one page and one slot free on restart, then asks for a different allocation.

```text
node --expose-gc packages/fungi/memory/tests/owner/retention-profile.mjs --capacity
```

## Class evidence before authority

The previous reuse check returns −1 for every class except LIVE. Its
refusal does not distinguish an unknown token from a known inactive
class. The owner now uses the [class check](../src/owner-class.fungi)
before reading authority. It combines the identity, consumption flag,
M02 ownership observation and existing reuse result. The latter still
prevents admission. The unchanged linked policy retains its original
behaviour if called directly.

| Handle presented | Local memory evidence | Class exit |
| --- | --- | --- |
| Current, unconsumed LIVE with confirmed reuse eligibility | 1 | 1, proceed to the authority check |
| LEASED, RELEASED, QUARANTINED or EXHAUSTED | −1 | −1 |
| Unrecognised class with a current unconsumed identity | 0 (UNKNOWN) | −1 |
| Stale, foreign, terminal or consumed, including an unknown class | −1 | −1 |

These are class tokens at the owner entry. Storage state numbers belong
to a different encoding. Passing this check cannot issue a ticket by
itself. Each decoded class refusal attempts the same linked journal write.
Its verdict records the final −1. The returned memory field distinguishes
uncertainty from denial. A failed write still stops this owner.

Run `node packages/fungi/memory/wasm/class.mjs` for the independent
rebuild and `node --test packages/fungi/memory/tests/owner/class-evidence.test.mjs`
for the class matrix. The tests use synthetic reservations.

## Keep a known refusal when another signal is unavailable

The Fungi admission policy decodes CLI, reply and restart observations in their
respective gates and composes them with independent lifecycle decisions. A
known denial remains DENY when another observation is UNKNOWN. An ambiguous
observation without a denial remains UNKNOWN. Both outcomes withhold at -1.

The host evaluates the policy once on the current snapshot. The previous
host-side second evaluation is no longer needed. No allocation, dispatch or
cleanup is repeated.

## Journal host I/O outcomes

The synchronous Node filesystem boundary translates operating-system exceptions
into explicit outcomes. The governed Fungi policies retain their typed exits.
Journal creation failure returns a blocked owner. A failed journal write or sync
withholds the refusal and leaves the charge pending. A failed close returns
-1. The diagnostic verifyJournal returns false for an unverified anchor or
unavailable journal. It grants no authority.

This covers the journal boundary. Other host and database initialization paths
still need separate failure-path qualification. Preserve incomplete storage
for review and do not retry an indeterminate append.

An out-of-range operation remains DENY even when the reply is ambiguous. The Fungi operation check runs before reply decoding.
