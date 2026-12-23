# Memory recovery R&D and remaining evidence

23 December 2026

## User direction

The coordinated rollback and independent epoch issue is DEFERRED by user direction. Document it and keep it on the TODO list. Do not attempt its implementation or resume that issue automatically. Other authorised memory work can continue.

## Evidence

Application commit `b6edfc5647453a93da50153e50aa2029e94108c7` adds the Galerina recovery rule and separate recovery record. Commit `e2c3b821f682c6a819cb9e9ee8e2c08568254815` corrects the corruption fixture. The installed test `packages/fungi/memory/tests/owner/live-ledger.test.mjs` includes the control named `restart record cannot attest to its own complete rollback`. Restoring the ledger, issuer and recovery record together in place still permits reuse of epoch 2. A fresh process can reject the old pair only when independent current evidence survives.

## Research needed

1. **Independent epoch authority.** Establish where the latest issued epoch can be retained outside the files and backups that can roll back together. Identify the trusted component and its failure assumptions.
2. **Atomic recovery across participants.** Specify what happens before and after each durable write, including crashes, incomplete flushes, lost acknowledgements and uncertain completion. Recovery must preserve quarantine and withhold when completion is unproved.
3. **Protected recovery evidence.** Establish who can read, update, replace, copy or restore the authoritative record. Verify the proposed protection on each intended operating system. A checksum alone cannot authenticate its writer.
4. **Concurrent and repeated recovery.** Bind each transition to a single-use claim. Test competing controllers, stale observations, replay, duplicate acknowledgements and abandoned claims.
5. **Copy and borrower custody, RD-1414.** Account for clones, transferred buffers, views and asynchronous retention. Prove erasure or continued quarantine for every derivative before returning capacity.
6. **Bounded memory and evidence retention, M08/M18/M19.** Determine how spent handles, journal records and quarantined allocations can be retained or reclaimed within explicit limits without permitting reuse.
7. **Legacy entry paths and owner identity, M03.** Inventory every memory entry in Galerina, SLIDE and lyth-weaver. Prove that each route either uses the owner or refuses. Verify epoch, allocation and generation across each handoff.
8. **Platform and cross-repository evidence.** Determine trustworthy Windows ownership and permission observations, map unsupported cases to UNKNOWN, and compare the complete decision set across Galerina, SLIDE and lyth-weaver. Rust/VOX are verification only.

Items 1–4 describe the parked recovery issue. This document records research questions and supplies no permission to implement or deploy a recovery service.

## Closure evidence

Any future recovery proposal needs independent evidence for freshness and provenance, tests at every interrupted transition, refusal of stale or missing claims, preservation of outstanding charges, and repeated negative controls. Keep all existing failure reports, historical pins and receipts intact. Galerina logic belongs in `.fungi`. UNKNOWN remains evidence and enforcement exits at K3 −1.
