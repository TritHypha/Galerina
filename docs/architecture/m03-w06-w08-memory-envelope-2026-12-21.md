# M03, W06, and W08 memory envelope

**Date:** 2026-12-21 (Europe/London)  
**Status:** Local contract record. It admits nothing, flips no Step Z flag, and does not change DEPLOYMENT HOLD.  
**Module:** `packages/fungi/core/memory-envelope/src/memory_envelope.fungi`  
**Base:** Galerina `e2ddc3e9d6378e0ef3a39129069f837383103d44`

Cited, not pasted:

- Galerina TODO M03 line and the M01–M20 programme, git blob `112e23f6e6dd5800627297cb2098a267fa0e4bb2` at that base. This row appends a status clause to the M03 line only. The checkbox stays open because the cross-layer replacement is not done.
- Public envelope spec RD-0393: `ZTF-Knowledge-Bases/research/rd/RD-0393-resource-budget-contract-element-declared-envelope-spec.md`, git blob `8d636839da766029318ba1d731a4951a3c2c4d7d` at ZTF-Knowledge-Bases `9f4ae70ee3634db34fddcee05042052a1186fabe`.
- Index: `ZTF-Knowledge-Bases/research/RD-TODO-MAP.md`, git blob `f0e0c89c342015047eb6be95dcbeb30caed5741b`.

Internal codes are `ALLOW = 1`, `UNKNOWN = 0`, `DENY = -1`. Any other Int, including wire `-128`, is out of domain and returns UNKNOWN before it is composed with a sibling verdict. `k3MemAnd` is strong Kleene AND: DENY dominates UNKNOWN, and UNKNOWN composed with ALLOW is UNKNOWN. `k3MemOr` is strong Kleene OR and is not called by admission. It exists so a recompiled AND-to-OR mutant still typechecks and then fails the DENY probe.

## 1. M03 owner-issued identity

`k3MemIdentity` verifies `(ownerEpoch, allocId, generation)` against the expected triple and `maxGeneration`.

- Every identity token must be `>= 1`. Zero and every negative Int, including wire `-128`, are UNKNOWN.
- Evidence must be exactly fresh `1`. Missing evidence `0`, and every Int outside `{0, 1}`, are UNKNOWN. Missing evidence returns before a mismatch, so a missing record is not a known-absent DENY.
- On fresh evidence and valid tokens, a mismatched owner epoch, alloc id, or generation is DENY.
- `generation > maxGeneration` or `expectedGeneration > maxGeneration` is DENY.
- A matching identity with `generation == maxGeneration` is ALLOW. The current identity may sit on the ceiling.

`k3MemIdentityNext` is the next-issue gate. It does not compute `generation + 1`. `generation >= maxGeneration` is DENY, including `2147483647`, so the counter never wraps to 0 or 1. A generation strictly below a valid ceiling is ALLOW when the owner epoch and alloc id match.

## 2. W06 chunk ceiling

`k3MemChunk` admits one new chunk only when accounting evidence is fresh and all of these hold:

- `chunkBytes >= 1`, `usedBytes >= 0`, `maxBytes >= 1`, `activeChunks >= 0`, `maxChunks >= 1`. Anything else in those positions is UNKNOWN.
- `usedBytes > maxBytes` is DENY. The subtraction `maxBytes - usedBytes` runs only after that comparison has returned.
- `chunkBytes > maxBytes - usedBytes` is DENY.
- `activeChunks >= maxChunks` is DENY.
- Otherwise ALLOW.

## 3. W08 envelope and cancel

`k3MemEnvelope` allows a child to tighten or equal its parent on memory, fuel, and steps. Zero equals zero and is ALLOW. Any child amount greater than its parent is DENY. A negative amount is UNKNOWN. Missing or out-of-domain evidence is UNKNOWN.

`k3MemCancel` returns ALLOW only for `(0, 0)`. `cancelRequested == 1` is DENY. `workerActiveOnCancel == 1` is DENY. Any Int outside `{0, 1}` is UNKNOWN. Cancellation while a worker is active withholds the commit. This module does not release a worker; quiescence is an input, not a side effect.

## 4. Composed admission

`k3MemAdmit` returns UNKNOWN immediately when any verdict is outside `{-1, 0, 1}`, when cancel or worker activity is outside `{0, 1}`, or when evidence is outside `{0, 1}`. That early return is not Kleene-composed with a sibling DENY.

When every input is in domain, the join is `AND(AND(identity, chunk), AND(envelope, cancel))`. Fresh evidence `1` returns that join. Missing evidence `0` returns `AND(UNKNOWN, join)`, so DENY stays DENY and a lattice ALLOW becomes UNKNOWN.

| identity | chunk | envelope | cancel | worker | evidence | result |
|---|---|---|---|---|---|---|
| ALLOW | ALLOW | ALLOW | 0 | 0 | 1 | ALLOW |
| DENY | UNKNOWN | ALLOW | 0 | 0 | 1 | DENY |
| UNKNOWN | UNKNOWN | UNKNOWN | 0 | 0 | 1 | UNKNOWN |
| DENY | ALLOW | ALLOW | 0 | 0 | 0 | DENY |
| ALLOW | ALLOW | ALLOW | 0 | 0 | 0 | UNKNOWN |
| ALLOW | ALLOW | ALLOW | 1 | 0 | 1 | DENY |
| ALLOW | ALLOW | ALLOW | 0 | 1 | 1 | DENY |
| DENY | ALLOW | ALLOW | 0 | 0 | 2 or -128 | UNKNOWN |

The boundary grid is `{0, 1, -1, 2, -2, -128, 2147483647, -2147483648}`. On that grid, admission has one ALLOW cell: `(1, 1, 1, 0, 0, 1)`.

## 5. What this does not do

No file under `packages/fungi/memory` calls this module. Packed arena codes are a different space. `packages/fungi/memory/src/secret-arena.fungi`, git blob `44d8bff9ac141c6a0af50837d3bef0e070718691`, uses packed `100` live, `150` stale, and `140` invalid or exhausted, and refuses a wrap at generation `2147483646` with code `140`. `packages/fungi/memory/src/cleanup-evidence.fungi`, git blob `3ff99d9fc7f6a79153b90331f60235cc3642d18b`, uses `generationMismatchCode = 3`. Neither is an owner-epoch plus alloc-id K3 check.

`packages/fungi/products/**` was not changed. `packages-ts/` was not changed. Live host integration is a typed UNKNOWN. This document is not production clearance.
