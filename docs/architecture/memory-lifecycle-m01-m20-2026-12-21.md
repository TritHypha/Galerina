# Memory lifecycle M01–M20

**Date:** 2026-12-21 (Europe/London)  
**Status:** Local contract record. It admits nothing, flips no Step Z flag, and does not change DEPLOYMENT HOLD.  
**Module:** `packages/fungi/core/memory-lifecycle/src/memory_lifecycle.fungi`  
**Base:** Galerina `cec9338d0069b7dddb9c0b59d4e0c99660aed77f`

`<KB_ROOT>` means the ZTF-Knowledge-Bases checkout. Private bodies are not copied.

Cited, not pasted:

- Galerina TODO at that base, git blob `8bd737db5249cb2cd4af1a92d6af326b70432fc8`. This row appends a status clause to the M05 line, the M08 line, and the 5-class line. Those checkboxes stay open. The mutation-testing entry on the following line is unchanged.
- B2 contract, read only: `packages/fungi/core/memory-envelope/` and `docs/architecture/m03-w06-w08-memory-envelope-2026-12-21.md`.
- `<KB_ROOT>/private/research/rd/RD-2379-memory-management-explained-simply-part-3-01524-transcript-intake-PRIVATE.md`, blob `c9b81e201a685dd7eaaa431d8a8b0dcc884721da`, at `<KB_ROOT>` HEAD `9f4ae70ee3634db34fddcee05042052a1186fabe`.
- `<KB_ROOT>/private/research/rd/RD-2389-introduction-to-use-after-free-vulnerabilities-userafterfree-challenge-walkthrough-part-1-01534-transcript-intake-PRIVATE.md`, blob `0bea1e38cf5434de988ed7e53ce35ec3c975646e`.
- `<KB_ROOT>/private/research/rd/RD-2577-dynamic-memory-allocation-c-programming-tutorial-PRIVATE.md`, blob `e82bf370fda6a4ab62b49d5056c34478e28a19d8`.
- `<KB_ROOT>/private/research/rd/RD-2588-28-dynamic-memory-allocation-in-c-c-programming-for-beginners-PRIVATE.md`, blob `83537bd3381e64b24c91cd978d4787fcbec01c72`.
- `<KB_ROOT>/private/research/rd/RD-2589-dynamic-memory-allocation-in-c-malloc-calloc-realloc-free-PRIVATE.md`, blob `933755828553bbcf131e41a3832181b604d757af`.
- `<KB_ROOT>/private/research/rd/RD-2598-memory-management-explained-simply-part-2-PRIVATE.md`, blob `072f48dfee9d63b75bd60e8a3d8f92ec26bab2ee`.

Internal codes are `ALLOW = 1`, `UNKNOWN = 0`, `DENY = -1`. Any other Int, including wire `-128`, is out of domain. `k3LifeAdmit` returns UNKNOWN for an out-of-domain input before that input is composed with a DENY sibling. In-domain DENY still dominates UNKNOWN. `k3LifeOr` is not called by admission.

## 1. Five classes

`k3LifeClass` accepts one token:

| token | class | fresh evidence |
|---|---|---|
| 1 | LIVE | ALLOW |
| 2 | LEASED | DENY |
| 3 | RELEASED | DENY |
| 4 | QUARANTINED | DENY |
| 5 | EXHAUSTED | DENY |
| any other Int | unlisted | UNKNOWN |

Missing evidence is UNKNOWN for every token, including LIVE.

## 2. Gates

| gate | ALLOW | DENY | UNKNOWN |
|---|---|---|---|
| `k3LifeGeneration` | `1 <= generation < maxGeneration` | `generation >= maxGeneration` on valid tokens | missing evidence, or any token `< 1` |
| `k3LifeStale` | generations equal and both `>= 1` | handle predates the slot, or any other decided mismatch | missing evidence, or any token `< 1` |
| `k3LifeStuck` | residue exactly `0` | residue `> 0` | negative count, or missing evidence |
| `k3LifeLease` | live count exactly `0` | live count `>= 1` | negative count, or missing evidence |
| `k3LifeExpiry` | `nowTicks < deadlineTicks`, both `>= 0` | `nowTicks >= deadlineTicks`, including equality | a negative tick, or missing evidence |
| `k3LifeCancel` | cancel `0` and worker `0` | either flag `1` | any Int outside `{0, 1}` |
| `k3LifeRestart` | release state `1` | release state `-1` | state `0`, or any Int outside `{-1, 0, 1}` |
| `k3LifeCustody` | tracked `1` and `1 <= copyBytes <= maxCopyBytes` | tracked `0` with a positive copy, or bytes above the bound | invalid accounting, or missing evidence |
| `k3LifeRetention` | both retained counts are `<=` their positive bounds | either count above its bound | a negative count, a non-positive bound, or missing evidence |
| `k3LifeReset` | retained-across-reset flag `0` | flag `1` | any other flag, or missing evidence |
| `k3LifeErase` | erase flag `1` | fresh evidence that erase is `0` | any other flag, or missing evidence |
| `k3LifeAlias` | expired flag `0` | flag `1` | any other flag, or missing evidence |

Generation exhaustion does not add one, so `2147483647` cannot wrap. The B2 module is not edited. Custody and retention compare with `>`; they do not subtract.

## 3. Composed admission

`k3LifeAdmit` checks every verdict, both cancel flags, and evidence before it builds the Kleene join. Fresh evidence `1` returns the join. Missing evidence `0` returns `AND(UNKNOWN, join)`.

| case | result |
|---|---|
| every verdict ALLOW, cancel `0`, worker `0`, evidence `1` | ALLOW |
| one verdict DENY, another UNKNOWN, evidence `1` | DENY |
| every verdict ALLOW, evidence `0` | UNKNOWN |
| one verdict DENY, evidence `0` | DENY |
| any verdict outside `{-1, 0, 1}`, even beside DENY | UNKNOWN |
| cancel `2` or worker `-128`, even beside DENY | UNKNOWN |
| evidence `2` or `-128` | UNKNOWN |

## 4. Requirement map

`docs/TODO.md` names the programme and the examples in parentheses. It does not give a separate predicate for every number from M01 through M20. A number with no distinct predicate in that file or in this row's assignment is typed UNKNOWN. This table does not invent those predicates.

| item | coverage |
|---|---|
| M01 | typed UNKNOWN here. The TODO already records a landed `auth-verify-e2e.fungi` check on an earlier line. This module does not reimplement it. |
| M02 | typed UNKNOWN. No distinct predicate in the TODO line. |
| M03 | partially covered. `k3LifeGeneration` reuses the B2 ceiling rule by value. `packages/fungi/core/memory-envelope/` was not edited and is not called. |
| M04 | typed UNKNOWN here. The TODO already records landed wipe ordering elsewhere. This module does not reimplement it. |
| M05 | local gate `k3LifeCustody`. Not wired. Checkbox stays open. |
| M06, M07 | typed UNKNOWN. No distinct predicate in the TODO line. |
| M08 | partially covered by `k3LifeRetention` together with M18 and M19. The sources do not split three predicates. |
| M09–M17 | typed UNKNOWN. No distinct predicate in the TODO line. |
| M18, M19 | partially covered by the same retention gate as M08. |
| M20 | typed UNKNOWN. No distinct predicate in the TODO line. |
| stuck-byte quarantine | local gate `k3LifeStuck`. |
| stale generation | local gate `k3LifeStale`. |
| concurrent secret lease | local gate `k3LifeLease`. |
| lease expiry at the exact deadline | local gate `k3LifeExpiry`. Equality is DENY. |
| cancellation while a worker is active | local gate `k3LifeCancel`. |
| restart after uncertain release | local gate `k3LifeRestart`. State `0` is UNKNOWN. |
| cross-repo parity | typed UNKNOWN. This row does not edit SLIDE or lyth-weaver. |
| host integration | typed UNKNOWN. |

## 5. Hostile vectors

| vector | gate | decided refusal |
|---|---|---|
| RD-2379 arena-reset pointer retention | `k3LifeReset` | a reference kept across reset is DENY |
| RD-2389 stale ref across allocator reuse | `k3LifeStale` | a handle generation that predates the slot is DENY; missing evidence stays UNKNOWN |
| RD-2577 erase-on-free | `k3LifeErase` | fresh evidence of no erase is DENY; missing evidence stays UNKNOWN |
| RD-2588, RD-2589, RD-2598 realloc / in-place compaction alias expiry | `k3LifeAlias` | one predicate. An expired alias is DENY |

## 6. What this does not do

No file under `packages/fungi/memory` calls this module. Those files keep packed codes:

- `packages/fungi/memory/src/secret-arena.fungi`, blob `44d8bff9ac141c6a0af50837d3bef0e070718691`
- `packages/fungi/memory/src/cleanup-evidence.fungi`, blob `3ff99d9fc7f6a79153b90331f60235cc3642d18b`
- `packages/fungi/memory/src/region-keys.fungi`, blob `b0519419388d8a319f2198d81631e84572f17fe2`
- `packages/fungi/memory/src/release-commit-point.fungi`, blob `b38e774f8e2150a74fed5cc19fb092dcf640cdb3`
- `packages/fungi/memory/src/release-idempotency.fungi`, blob `40db52eb0f365a523b4327a964d297f824b59333`
- `packages/fungi/memory/src/kernel.fungi`, blob `6df9a64a4415afba94dc45f5f0d63a104ef54010`

`packages/fungi/products/**` was not changed. `packages-ts/` was not changed. Live host integration is a typed UNKNOWN. This document is not production clearance.
