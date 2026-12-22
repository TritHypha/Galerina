# Memory verification register, 22 December 2026

The [December TODO list](../TODO.md#L56) and [roadmap](../ROADMAP.md#L156) are the plan. The [status ledger](../../governance/status-ledger.json#L48) governs integration. The [three boundaries](memory-rd-1413-1415-release-review.md) still require an independent review of one protected operation. The work driver stays paused. All examples below use synthetic data.

## What changed

| Requirement | Repeated observation | Decision still needed |
| --- | --- | --- |
| M03 owner identity | With one allocation the synthetic host issued 256 successive generations and rejected spent tickets. A second controller fenced the first. | Prove a single protected issuer across all consumers and restarts, including rollback of the issuer itself. Caller fields cannot establish identity. |
| M05 copy custody | Linux verification observed a zeroed original and a surviving owned copy. A deliberate change that admitted an untracked copy was caught. | Keep sensitive operations within the accountable owner. Bind every derivative to a bounded lease and prove erasure or quarantine before retiring the charge. |
| M08 retention | The earlier 256 cancellations left zero live charges and 256 issuance rows. File lengths rose from 36,864 to 45,056 bytes. The [longer observation](#m08-retention-across-controller-restarts) measures 1,024 cancellations and an abandoned ticket separately. The [mixed measurement](#m08-under-simultaneous-cancellation-and-quarantine) records the full history alongside 32 quarantined charges. | Establish long-run bounds for resident pages and stored history. |
| M18 and M19 | The retained spent tickets could not cancel a later reservation. Restart left one 4,096-byte charge quarantined and blocked a new one-page request. | Exhaustion still withholds. No safe reclamation or audit compaction protocol has been approved. |
| Five classes and M01–M20 | [Local checks](../../packages/fungi/core/memory-lifecycle/src/memory_lifecycle.fungi) distinguish live, leased, released, quarantined and exhausted. Only fresh live instances can pass class admission. | Verify each lifecycle transition, reason, allowed effect and resulting state on the actual host. The complete cross-repository matrix remains open. |
| #13 reference twins | [Byte parity](memory-width-review-2026-12-22.md) passed for 256 inputs. Reasons vary. Rust/VOK was an independent verifier only. | Require an independent model per supported profile before any optimisation may remove a check. |
| Host qualification | [Host tests](../../packages/fungi/core/compute-pacing/tests/host-review.test.mjs) connected compiled GPU evidence, runtime epoch freshness, compute pacing and a separate authority check in memory. One of 15,625 combinations passed each time. No device or real operation ran. | Verify telemetry source, clock, deadlines, cancellation, cleanup and device isolation on each real target. |
| #05, #11 and #15 | Keep the December decisions above with their dates. The [S11 report](memory-s11-review-2026-12-22.md) identifies the older receipt and current holds. | Preserve local plan edits. Resolve RD-0266, RD-0755 and RD-0873 collisions and missing legacy links with the knowledge-base owner. No private index edits. |

## M08 retention across controller restarts

The [standalone observation](../../packages/fungi/memory/tests/owner/retention-profile.mjs) runs in a disposable process with synthetic one-byte requests. Each controller cancels 128 reservations. The test keeps the spent tickets alive, checks that a second cancellation fails, then releases the references. It samples after two collection requests on separate event-loop turns. No worker is dispatched.

Both Windows runs on Node 24.22.2 observed 128 reachable tickets while held and zero after release in each of eight batches. A control that deliberately kept one reference reported one surviving ticket. That control and a separate run without access to the collector both returned UNKNOWN and exited at −1. The observations give the test no authority over the ledger.

| Run | Sample | Issued | Used heap (bytes) | Resident process (bytes) | Directory file lengths (bytes) | Charge (bytes) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | start | 0 | 5,924,096 | 66,854,912 | 45,056 | 0 |
| 1 | released | 1,024 | 5,449,992 | 126,726,144 | 81,920 | 0 |
| 1 | quarantined | 1,025 | 5,480,912 | 126,431,232 | 81,920 | 4,096 |
| 2 | start | 0 | 5,924,168 | 67,153,920 | 45,056 | 0 |
| 2 | released | 1,024 | 5,450,064 | 127,361,024 | 81,920 | 0 |
| 2 | quarantined | 1,025 | 5,480,984 | 126,889,984 | 81,920 | 4,096 |

In each run a ninth controller left one valid reservation unresolved. Its ticket was no longer reachable at the first restart. Four successive controllers still counted the page as quarantined and refused the next request. All 1,025 issuance rows remained. Collection cannot establish release or erasure.

The resident process grew while the measured heap fell. Resident memory includes the runtime, native allocations and other pages. These observations cannot identify the cause of growth, establish a long-run bound or justify dropping records. Keep M08 open. File lengths vary with the schema, so preserve the earlier 256-ticket observation separately.

```powershell
node --expose-gc packages/fungi/memory/tests/owner/retention-profile.mjs
```

## M08 charge history and proof compatibility

The [host](../../packages/fungi/memory/host/owner.mjs) now asks SQLite for the ordered charge rows as one bounded string on each check. It still reads the full history. Six signed 64-bit integers, brackets, commas and a separator fit in 128 ASCII bytes per row. A valid body fits in 524,288 bytes. One extra row detects overflow. This bound applies only to the encoded charge section. Sorting, the rest of the proof and the process need additional memory.

The [comparison tests](../../packages/fungi/memory/tests/owner/charge-history.test.mjs) recompute the earlier row-by-row format. Both stores matched at 15 sizes from zero to 4,096 rows and at the signed 64-bit extremes. A change to any of the six fields produced DENY. Overflow and 18 malformed values left both saved proofs untouched, with UNKNOWN evidence and a −1 exit on persistence. The fixture allows invalid storage types so it can test the reader independently of the production schema.

| Run | After change | Issued | Used heap (bytes) | Resident process (bytes) | Directory file lengths (bytes) | Charge (bytes) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | start | 0 | 5,928,104 | 66,895,872 | 45,056 | 0 |
| 1 | released | 1,024 | 6,478,856 | 77,926,400 | 81,920 | 0 |
| 1 | quarantined | 1,025 | 6,509,472 | 77,631,488 | 81,920 | 4,096 |
| 2 | start | 0 | 5,928,032 | 67,055,616 | 45,056 | 0 |
| 2 | released | 1,024 | 6,478,784 | 76,922,880 | 81,920 | 0 |
| 2 | quarantined | 1,025 | 6,509,400 | 77,836,288 | 81,920 | 4,096 |

At 1,024 cancellations, the two Windows observations used 38.5% and 39.6% less resident memory than the corresponding runs above. Used heap rose by about 1 MiB compared with the previous version at that point. Both new runs still recorded 1,025 rows after the abandoned reservation, a 4,096-byte quarantine through four restarts and zero reachable spent tickets after each release. These are process samples on one machine. They establish neither a peak nor a permanent bound. Keep M08 open.

In each direction the two versions took turns opening the same new storage pair. Four epochs each generated eight cancelled tickets and eight recorded replay refusals. The next reader confirmed 32 settled charges, zero in use and zero quarantined. After one charge was changed in the disposable fixture, both readers returned DENY, exit −1 and HELD. The ledger, issuer and four journals retained their pre-attempt file digests. This exercises a change to one store. Coordinated rollback of every witness remains outside this test.

Two separate Windows trials filled a fresh ledger using the ordinary host interface. Each cancelled 128 synthetic reservations in each of 32 epochs. At capacity, four more controllers each had a free page and valid synthetic permissions. The issue limit still blocked the next request. The host returned UNKNOWN with exit −1. There was no new ticket, handle generation change or charge row. Reopening did not recover capacity. An owner can still add a journal anchor on restart. The charge limit alone cannot bound all stored evidence. Each trial sampled 100 points. The refusal reason is UNVERIFIED for both a full history and an unavailable inspection. Report a full history only when the same controller returns a successful inspection with 4,096 issued entries. Otherwise keep the cause UNKNOWN and withhold. The final points are below.

| Run | Sample | Epoch | Issued | Used heap (bytes) | Resident process (bytes) | File lengths (bytes) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | exhausted | 36 | 4,096 | 6,632,328 | 90,603,520 | 192,512 |
| 2 | exhausted | 36 | 4,096 | 6,628,936 | 90,509,312 | 192,512 |

## Behavioural mutation testing

The [catalogue](../../scripts/lib/fungi-mutation-review.mjs) checks a compiler constant, replay freshness, a small application example, copy and retention limits, cancellation, worker state, signed ranges, verdict types, minimum negation, DENY dominance, invalid wire input, conjunction and independent authority. Each case requires a clean source result, exactly one source edit, a separately compiled WASM variant and the specific wrong result predicted before the edit. The original bytes are rehashed. The original is never rewritten.

The [root runner](../../scripts/run-all-tests.cjs) requests this check after a successful full package run in its own workspace. It keeps package counts separate. Named, core-only and fixture runs convey no mutation evidence. A failure to compile or start, a timeout, a trap, missing observations or an unexpected result withholds completion. An unchanged output on a witness is a survivor. Equivalence requires a separate proof.

One separate positive control changes a Boolean guard to an explicit comparison with true. Both versions must return 333 on false and 777 on true. This exhausts the declared Boolean domain. The equivalent variant earns no detection.

The 30 behavioural cases include the 13 memory-envelope changes from the [envelope suite](../../packages/fungi/core/memory-envelope/tests/memory_envelope.test.mjs) and two owner-class changes. Some exercise the same guard with different edits. The [Galerina evidence rules](../../packages/fungi/core/mutation-testing/src/observations.fungi) distinguish a predicted change (+1), survival (−1) and UNKNOWN (0). Only a predicted change earns a positive exit. Coverage is limited to the registered cases. The older in-place mutation script was not run. Neither this catalogue nor successful tests change the [integration hold](../../governance/status-ledger.json#L48).

Windows currently withholds the supervised run. The local process warden receipt matches the binary, while the hashes of its source, manifest and lockfile differ. Keep the receipt intact and obtain a separately verified local build before relying on that runner. Direct diagnostic results cannot replace the supervised result. The WSL test uses the existing Git environment isolation utility for the child process only.

```powershell
node --test packages/fungi/memory/tests/owner/retention-review.test.mjs
node --test packages/fungi/core/compute-pacing/tests/host-review.test.mjs
node scripts/lib/fungi-mutation-review.mjs
node --test scripts/tests/fungi-mutation-review.test.mjs scripts/tests/fungi-app-mutations.test.mjs
```

### Register a Galerina application test

For a synthetic example see the [complete test](../../scripts/tests/fungi-app-mutations.test.mjs). Place a test next to the source in your usual Node test suite. Adjust the import to the local verifier. Once registered, the check runs with that suite. The project runner does not discover arbitrary applications.

```js
import test from "node:test";
import assert from "node:assert/strict";
import {reviewFungiApp} from "./scripts/lib/fungi-app-mutations.mjs";

test("the second item earns the quantity discount", async () => {
  const report = await reviewFungiApp(new URL("./order.fungi", import.meta.url), [
    ["lower", "count < 2", "count <= 2", "price", [2], 5, 8]
  ]);
  assert.equal(report.exit, 1, report.claims.join(" "));
});
```

Each row contains a unique identifier, a literal fragment occurring once, replacement text, flow name, arguments, expected original result and predicted faulty result. Supply 1–32 rows, up to 32 arguments per row and at most 128 KiB each for the source and encoded plan. Use standalone pure flows with Int or Bool inputs and an Int result. Encode Bool arguments as 0 or 1. The [adapter](../../scripts/lib/fungi-app-mutations.mjs) runs one supervised verifier per file with a 60-second limit and 16 KiB output limit. Any unresolved claim, surviving fault, source change or missing process evidence returns −1. An empty claim list on refusal means there is no usable report.

Use disposable public examples only. The verifier leaves temporary copies on disk and never edits the original. The digest binds the source and plan to the report for this test. It does not authenticate a hostile test host. No application callback is accepted as the verifier.

## M08 history exhaustion across epochs

The previous controller returned UNKNOWN at a full history. A Windows control filled all 4,096 records with 4,095 cancelled tickets and one abandoned reservation. At the next four boots, a new allocation still had a free slot and a free page. Each attempt returned `UNVERIFIED` with evidence 0 and exit −1.

The [owner](../../packages/fungi/memory/host/owner.mjs) now measures the retained record count again under the transaction lock. The [Galerina retention rule](../../packages/fungi/core/memory-lifecycle/src/memory_lifecycle.fungi) checks whether the requested record fits. An established overflow returns DENY with exit −1 before insertion. A count that is unavailable, malformed or inconsistent cannot grant permission. A second SQL limit and paired storage proofs remain in force.

The [budget tests](../../packages/fungi/memory/tests/owner/budget.test.mjs) lower the proof limit in a private test module. The original SQL insertion guard remains at 4,096. This distinguishes a refusal before insertion from a later rollback. The [capacity observation](../../packages/fungi/memory/tests/owner/retention-profile.mjs) retains the real limits. Inspect each sample for issued records, retained references, page charges, process memory and file lengths.

```powershell
node --expose-gc packages/fungi/memory/tests/owner/retention-profile.mjs --capacity
```

The history limit constrains ticket records. Resident process memory and file lengths are measurements on one host. Neither establishes a universal byte bound. The owner has no approved protocol for reclaiming these records. Keep M08, M18 and M19 open.

## M08 under simultaneous cancellation and quarantine

The [mixed retention measurement](../../packages/fungi/memory/tests/owner/mixed-retention.mjs) uses a fresh pair of
stores in a disposable process. Each of 32 epochs issues 127 one-byte
reservations that the owner cancels, plus one reservation that remains
charged. The controller recovers 16 abandoned tickets on restart. The
other 16 go directly to quarantine after a synthetic unresolved copy
report. Eight reports supply positive residue and eight lack proof of
erasure. DENY and UNKNOWN both exit at −1. No worker runs.

The requested sizes cycle through 1, 4,096, 4,097 and 8,193 bytes.
The ledger charges 1, 1, 2 and 3 pages respectively. A second reader
checks the identity, generation, requested bytes, page charge and state
of every record at each ordinary sample. This independent read of the
same store cannot establish protection against simultaneous rollback.

| Observation per run | Result |
| --- | ---: |
| Cancelled tickets, each with a refused second cancellation | 4,064 |
| Quarantined reservations | 32 |
| Retained history records | 4,096 |
| Largest batch of reachable ticket objects | 128 |
| Reachable targets after dropping each batch | 0 |
| Maximum quarantined charge | 229,376 bytes |
| Maximum total charge while the last ticket was pending | 233,472 bytes |
| Maximum active slots including quarantine | 33 |

With one free page and one free slot, the owner refused 4,097 bytes.
The next one-byte request fit. After the last cancellation freed its page,
four further boots still refused the one-byte request because all history
records remained occupied. Each refusal left the generation and ledger
unchanged. These are logical limits for this test profile.

Each platform ran twice on the same Windows host. All four runs agreed
on the ledger and reference counts. The table records the highest
reported process peak and sampled heap and file sizes for each run.

| Platform and run | Process peak (KiB) | Used heap (bytes) | Data files (bytes) |
| --- | ---: | ---: | ---: |
| Windows 1 | 110,376 | 6,770,704 | 208,896 |
| Windows 2 | 110,608 | 6,770,800 | 208,896 |
| Ubuntu on WSL2 1 | 112,832 | 6,523,536 | 196,608 |
| Ubuntu on WSL2 2 | 113,672 | 6,523,464 | 196,608 |

Resident memory covers the entire process, including the diagnostic
reader. The size of the data files excludes transient peaks between
samples. Neither measurement demonstrates a resident memory bound,
physical secret erasure or permission to reclaim a history record.
The checks exercise the controller with declared counts and independent
measurements. They cannot discover unreported consumer copies.

Run in a disposable process from the repository root on Node 24.22.2.

```powershell
node --expose-gc packages/fungi/memory/tests/owner/mixed-retention.mjs
```

The negative control adds `--retain`. It holds one cancelled ticket
after dropping the batch. On Windows it reported one live target and
ended at −1 with UNKNOWN. Without `--expose-gc` the measurement refuses
before opening either store. A successful observation grants no authority.

## Five classes and M01–M20 at the owner entry

In the [class matrix](../../packages/fungi/memory/tests/owner/class-evidence.test.mjs),
the Galerina owner produces a record for each of 20 cases and each token
from 1 through 6. The first five are LIVE, LEASED, RELEASED, QUARANTINED
and EXHAUSTED. Token 6 represents unrecognised input. The same owner
continues across the 20 cases for each token. Its generation, issue count,
refusal count and remaining charge are checked after each case.

The M02 case presents the class itself. The remaining cases exercise
the corresponding obligation in the [local mapping](memory-completion-post-mr30-2026-12-21.md#local-lifecycle-mapping).
A class or identity refusal stops before later obligations. The 120
observations include one LIVE reservation followed by an unused
cancellation, 102 denials and 17 ambiguous observations. All 119
refusals exit −1. A second cancellation of the LIVE ticket also exits −1.

The host uses [Galerina class evidence](../../packages/fungi/memory/src/owner-class.fungi).
The signed wire representation of UNKNOWN is −128. The local evidence
value is 0. Test logs must retain this distinction. The independent
lease, cleanup, restart and worker checks remain necessary. A caller's
class field by itself cannot establish ownership, actual isolation or
physical erasure. The three projects still require independent identity
checks on real execution routes.
