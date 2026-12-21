# K3 widths, approved operators, and four boundary guards

**Date:** 2026-12-21 (Europe/London)  
**Status:** Local contract record. It admits nothing, flips no Step Z flag, and does not change DEPLOYMENT HOLD.  
**Module:** `packages/fungi/core/k3-widths/src/k3_widths.fungi`  
**Base:** Galerina `1198f8fb8664bc742a0a3ce18bbfacf5fd4dfec7`

`<KB_ROOT>` means the ZTF-Knowledge-Bases checkout. Private bodies are not copied. `docs/TODO.md` at this base is git blob `3ed4c1bc3a0d626995394a1057b9ca68863619dd` and was not edited.

Cited, not pasted:

- `packages/fungi/core/k3-derived-ops/src/k3_derived_ops.fungi`, blob `3576355b5e887ac6ce7e4453c7f2ac6c02944799`. Read only. Not edited.
- `docs/architecture/k3-derived-ops-proof-2026-12-21.md`, blob `ca2d5d0dad6ad4694e011217e2af94ffb1627c94`. Read only.
- `packages-ts/galerina-core-compiler/src/type-checker.ts`, blob `01fd9ae4a71cfb90ea511866741806dfca187ec1`. Read only.
- `packages-ts/galerina-core-compiler/src/wat-emitter.ts`, blob `e0ae5d4914fdbf94ac2e55ce8ab0738b56bfdbad`. Read only.
- `<KB_ROOT>/private/research/rd/RD-3671-implementation-of-restoring-division-PRIVATE.md`, blob `d11b228c27739175f52d5395e6ac21342c73fe43`, at `<KB_ROOT>` HEAD `9f4ae70ee3634db34fddcee05042052a1186fabe`.
- `<KB_ROOT>/private/research/rd/RD-3675-ieee-754-single-and-double-precision-PRIVATE.md`, blob `0ebea543e50a94fd995d2e3d9e044bfa9bd45af3`.

Internal codes are `ALLOW = 1`, `UNKNOWN = 0`, `DENY = -1`. Any other Int, including wire `-128`, is out of domain and returns UNKNOWN before composition. `k3wOr` is not called by admission.

## 1. Why widths are tokens

A scratch program outside this repository compiled six sources with the compiler dist. `Int8` parameters, an `Int16` return, and an `Int64` parameter type-checked. Returning the literal `200` from an `Int8` flow also type-checked. `return 0 - v` on an `Int8` parameter produced no strict i32 diagnostic. An `Int8` compared equal to an `Int`. The names compile. The range is not enforced, and negation of a width minimum is not refused by the checker. This module therefore carries every value as an `Int` plus an explicit width token. `packages-ts/` was not edited.

Supported width tokens are `8`, `16`, `32`, and `64`. Every other token is UNKNOWN.

## 2. Operators

These tables use only the codes `-1`, `0`, and `1`. An out-of-domain input returns UNKNOWN before the formula. The formulas match the read-only module by value: `NOT`, `AND`, `OR`, `IMPLIES = NOT a OR b`, `XNOR = (a IMPLIES b) AND (b IMPLIES a)`, and `XOR = (a OR b) AND NOT (a AND b)`.

XNOR, which is the same table as IFF:

| a \\ b | 1 | 0 | -1 |
|---|---|---|---|
| 1 | 1 | 0 | -1 |
| 0 | 0 | 0 | 0 |
| -1 | -1 | 0 | 1 |

XOR and exactly-one-of-2 are the same table:

| a \\ b | 1 | 0 | -1 |
|---|---|---|---|
| 1 | -1 | 0 | 1 |
| 0 | 0 | 0 | 0 |
| -1 | 1 | 0 | -1 |

Exactly-one-of-3, with no sum of codes:

- Two or three ALLOW inputs are DENY. An UNKNOWN cannot remove an ALLOW.
- Exactly one ALLOW, and the other two DENY, is ALLOW.
- Zero ALLOW and zero UNKNOWN is DENY.
- Every remaining in-domain triple is UNKNOWN, because an UNKNOWN can still change whether the ALLOW count is one.
- The three ALLOW triples are `(1, -1, -1)`, `(-1, 1, -1)`, and `(-1, -1, 1)`.

Bare `k3wImplies` is not an admission result. `IMPLIES(-1, 0)` and `IMPLIES(0, 1)` are both ALLOW. `k3wImpliesGated` returns that lattice only when evidence is exactly `1` and both operands are decided. Otherwise it returns `AND(UNKNOWN, lattice)` when evidence is the in-domain value `0`, so a lattice DENY stays DENY and a lattice ALLOW becomes UNKNOWN. Evidence outside `{0, 1}` returns UNKNOWN before the lattice.

## 3. Four guards

1. `k3wNegMin` and `k3wNegMin64` refuse the minimum of a width and do not compute the negation. Int8 `-128`, Int16 `-32768`, Int32 `-2147483648`, and the 64-bit pair `hi = -2147483648`, `lo = 0` are DENY. A value outside Int8 or Int16 is UNKNOWN on this guard. An unsupported width is UNKNOWN.
2. `k3wStore` checks the range before the value can be admitted. Fresh evidence and an in-range Int8 or Int16 value is ALLOW. An out-of-range value is DENY. Every Int32 bit pattern fits in Int32, so a fresh Int32 store is ALLOW. One Int cannot carry an Int64, so width `64` is UNKNOWN here.
3. A width token other than `8`, `16`, `32`, or `64` is UNKNOWN. It is not stored and it is not denied as if the range had been checked.
4. `k3wReadVerdict` returns the token only for `-1`, `0`, and `1`. Wire `-128`, `2`, and `127` are UNKNOWN. `k3wReadInt` returns ALLOW for other Ints, including `-128` used as an Int8 minimum, and returns UNKNOWN for the verdict codes `-1`, `0`, and `1`.

## 4. RD-3671 64-bit bounds

A signed 64-bit value is a pair `(hi, lo)`. `hi` is the high 32 bits as a signed Int. `lo` is the low 32 bits as a signed Int bit pattern. The module does not multiply by `2^32` and does not add the halves.

`k3wNarrow` admits a narrowing only when all of these hold:

- Evidence is fresh.
- The sign token is decided: `1` or `-1`. `0` and every other Int are UNKNOWN.
- Sign `1` agrees with `hi >= 0`. Sign `-1` agrees with `hi < 0`. A disagreement is DENY.
- The pair is sign-extended into 32 bits: `hi = 0` and `lo >= 0`, or `hi = -1` and `lo < 0`. Any other `hi` is DENY, including the 64-bit minimum.
- The resulting `lo` then passes `k3wStore` for the destination width. A value that fits in 32 bits but not in Int8 or Int16 is DENY.

Missing evidence stays UNKNOWN even when the bits would fit.

## 5. RD-3675 NaN

Wasm i32 exports cannot carry a NaN. The host must pass a class token. Class `2` means NaN and is DENY on fresh evidence. It is never returned as K3 UNKNOWN. Class `0` means a finite value and continues to the width store. Any other class is UNKNOWN. Missing evidence is UNKNOWN even for class `2`, because the class itself was not supplied as fresh evidence. A supplied fresh NaN is DENY.

## 6. Admission

`k3wAdmit` checks all six gate verdicts and the evidence token before the Kleene join. The one ALLOW cell in that domain is every verdict ALLOW, evidence `1`. An out-of-domain verdict beside a DENY sibling is UNKNOWN. In-domain DENY dominates UNKNOWN. Missing evidence `0` is `AND(UNKNOWN, join)`.

## 7. What this does not do

Nothing here is wired into `packages/fungi/memory`, `k3-derived-ops`, or a host. SLIDE lock-step is not this row. Live integration is a typed UNKNOWN. This document is not production clearance.
