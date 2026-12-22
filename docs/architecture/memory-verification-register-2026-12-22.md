# Memory verification register, 22 December 2026

The [December TODO list](../TODO.md#L56) and [roadmap](../ROADMAP.md#L156) are the plan. The [status ledger](../../governance/status-ledger.json#L48) governs integration. The [three boundaries](memory-rd-1413-1415-release-review.md) still require an independent review of one protected operation. The work driver stays paused. All examples below use synthetic data.

## What changed

| Requirement | Repeated observation | Decision still needed |
| --- | --- | --- |
| M03 owner identity | With one allocation the synthetic host issued 256 successive generations and rejected spent tickets. A second controller fenced the first. | Prove a single protected issuer across all consumers and restarts, including rollback of the issuer itself. Caller fields cannot establish identity. |
| M05 copy custody | Linux verification observed a zeroed original and a surviving owned copy. A deliberate change that admitted an untracked copy was caught. | Keep sensitive operations within the accountable owner. Bind every derivative to a bounded lease and prove erasure or quarantine before retiring the charge. |
| M08 retention | After 256 reservations and cancellations there were zero live charges and 256 issuance rows. Directory file lengths went from 36,864 to 45,056 bytes in each diagnostic run. | Retain a separate measure of heap, resident pages and on-disk audit history over sustained operation. File lengths cannot establish a heap bound. |
| M18 and M19 | The retained spent tickets could not cancel a later reservation. Restart left one 4,096-byte charge quarantined and blocked a new one-page request. | Exhaustion still withholds. No safe reclamation or audit compaction protocol has been approved. |
| Five classes and M01–M20 | [Local checks](../../packages/fungi/core/memory-lifecycle/src/memory_lifecycle.fungi) distinguish live, leased, released, quarantined and exhausted. Only fresh live instances can pass class admission. | Verify each lifecycle transition, reason, allowed effect and resulting state on the actual host. The complete cross-repository matrix remains open. |
| #13 reference twins | [Byte parity](memory-width-review-2026-12-22.md) passed for 256 inputs. Reasons vary. Rust/VOK was an independent verifier only. | Require an independent model per supported profile before any optimisation may remove a check. |
| Host qualification | [Host tests](../../packages/fungi/core/compute-pacing/tests/host-review.test.mjs) connected compiled GPU evidence, runtime epoch freshness, compute pacing and a separate authority check in memory. One of 15,625 combinations passed each time. No device or real operation ran. | Verify telemetry source, clock, deadlines, cancellation, cleanup and device isolation on each real target. |
| #05, #11 and #15 | Keep the December decisions above with their dates. The [S11 report](memory-s11-review-2026-12-22.md) identifies the older receipt and current holds. | Preserve local plan edits. Resolve RD-0266, RD-0755 and RD-0873 collisions and missing legacy links with the knowledge-base owner. No private index edits. |

## Behavioural mutation testing

The [catalogue](../../scripts/lib/fungi-mutation-review.mjs) checks a compiler constant, replay freshness, a small application example, copy and retention limits, cancellation, worker state, signed ranges, verdict types, minimum negation, DENY dominance, invalid wire input, conjunction and independent authority. Each case requires a clean source result, exactly one source edit, a separately compiled WASM variant and the specific wrong result predicted before the edit. The original bytes are rehashed. The original is never rewritten.

The [root runner](../../scripts/run-all-tests.cjs) requests this check after a successful full package run in its own workspace. It keeps package counts separate. Named, core-only and fixture runs convey no mutation evidence. A failure to compile or start, a timeout, a trap, missing observations or an unexpected result withholds completion. An unchanged output on a witness is a survivor. Equivalence requires a separate proof.

One separate positive control changes a Boolean guard to an explicit comparison with true. Both versions must return 333 on false and 777 on true. This exhausts the declared Boolean domain. The equivalent variant earns no detection.

Only these explicit cases are covered. The example shows how to register a new application flow. Coverage of arbitrary projects, all compiler and runtime logic and all memory-envelope mutations remains open. The older in-place mutation script was not run. Neither this catalogue nor successful tests change the [integration hold](../../governance/status-ledger.json#L48).

Windows currently withholds the supervised run. The local process warden receipt matches the binary, while the hashes of its source, manifest and lockfile differ. Keep the receipt intact and obtain a separately verified local build before relying on that runner. Direct diagnostic results cannot replace the supervised result. The WSL test uses the existing Git environment isolation utility for the child process only.

```powershell
node --test packages/fungi/memory/tests/owner/retention-review.test.mjs
node --test packages/fungi/core/compute-pacing/tests/host-review.test.mjs
node scripts/lib/fungi-mutation-review.mjs
node --test scripts/tests/fungi-mutation-review.test.mjs
```
