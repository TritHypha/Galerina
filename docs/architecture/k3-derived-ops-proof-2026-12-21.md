# K3 derived operators and the mandatory evidence-completeness gate

**Date:** 2026-12-21 (Europe/London)  
**Status:** Local proof artifact for Audit #04. It admits nothing, flips no Step Z flag, and does not change DEPLOYMENT HOLD.  
**Module:** `packages/fungi/core/k3-derived-ops/src/k3_derived_ops.fungi`  
**Lattice record:** `docs/architecture/k3-lattice-decisions-2026-10-28.md` section 3.0 (strong Kleene).

Internal codes in this module are `ALLOW = 1`, `UNKNOWN = 0`, `DENY = -1`. The wire codec is unchanged and is not used here: wire UNKNOWN is `-128`, and that byte is an out-of-domain input. Every Int outside `{-1, 0, 1}` returns `UNKNOWN`. These codes are governance lattice values. They are not arithmetic trits, and this module does not add them.

`evidenceComplete` is a separate bit, not a verdict. Only `1` means the caller already holds a complete evidence snapshot. `0` means missing or incomplete. Every other Int is out of domain. This module does not inspect evidence bytes. A forged `1` is a failure of the caller that was supposed to admit the snapshot, not a proof minted by this function.

## 1. Strong Kleene base

Order used by the definitions below: `DENY < UNKNOWN < ALLOW`. Comparisons in the module are logical comparisons of the internal codes. They are not numerical `min` or `max` on wire bytes. Wire order `-128 < -1 < +1` is the opposite of `DENY < UNKNOWN < ALLOW`, which is why raw-byte arithmetic is refused.

| NOT | result |
|---|---|
| DENY | ALLOW |
| UNKNOWN | UNKNOWN |
| ALLOW | DENY |

| AND | DENY | UNKNOWN | ALLOW |
|---|---|---|---|
| DENY | DENY | DENY | DENY |
| UNKNOWN | DENY | UNKNOWN | UNKNOWN |
| ALLOW | DENY | UNKNOWN | ALLOW |

| OR | DENY | UNKNOWN | ALLOW |
|---|---|---|---|
| DENY | DENY | UNKNOWN | ALLOW |
| UNKNOWN | UNKNOWN | UNKNOWN | ALLOW |
| ALLOW | ALLOW | ALLOW | ALLOW |

`AND` absorbs DENY. `OR` absorbs ALLOW. `UNKNOWN` is the result only when no absorbing decided value is present.

## 2. Derived operators

`IMPLIES(a, b) = NOT(a) OR b`

| IMPLIES | DENY | UNKNOWN | ALLOW |
|---|---|---|---|
| DENY | ALLOW | ALLOW | ALLOW |
| UNKNOWN | UNKNOWN | UNKNOWN | ALLOW |
| ALLOW | DENY | UNKNOWN | ALLOW |

Two cells are fail-open if this table is used as an admission result:

- `IMPLIES(DENY, UNKNOWN) = ALLOW`. A refused antecedent plus missing consequent knowledge authorizes.
- `IMPLIES(UNKNOWN, ALLOW) = ALLOW`. A missing antecedent plus an allowed consequent authorizes.

`IFF(a, b) = IMPLIES(a, b) AND IMPLIES(b, a)`

| IFF | DENY | UNKNOWN | ALLOW |
|---|---|---|---|
| DENY | ALLOW | UNKNOWN | DENY |
| UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |
| ALLOW | DENY | UNKNOWN | ALLOW |

Any UNKNOWN input is UNKNOWN. The nine Boolean corners where both inputs are decided match classical equivalence.

`XOR(a, b) = (a OR b) AND NOT(a AND b)`

| XOR | DENY | UNKNOWN | ALLOW |
|---|---|---|---|
| DENY | DENY | UNKNOWN | ALLOW |
| UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |
| ALLOW | ALLOW | UNKNOWN | DENY |

Any UNKNOWN input is UNKNOWN. The decided corners match classical exclusive-or. The other Boolean expansion, `(a AND NOT b) OR (NOT a AND b)`, agrees on all nine pairs under strong Kleene.

`ANY` is the fold of `OR`. `ALL` is the fold of `AND`. A fold whose count is outside `1..3` returns `UNKNOWN`. In particular a count of `0` is `UNKNOWN`, never a vacuous `ALLOW`: no evidence is not a yes. `ALL` of a set that contains DENY is DENY even when another element is UNKNOWN.

## 3. Why bare `(UNKNOWN => ALLOW) = ALLOW` is not authorization-safe

Let `U` be UNKNOWN, `A` be ALLOW, and `D` be DENY.

Bare Kleene gives `IMPLIES(U, A) = A`. The antecedent was not established. The implication treats that gap as enough to authorize the consequent. That is the opposite of fail-closed admission: a gate may authorize only from decided, present evidence.

The compound that Audit #04 names is the same hole with an extra disjunct:

`IMPLIES(U, A) OR D = A OR D = A`

The DENY disjunct does not repair it. `OR` absorbs ALLOW, so once the bare implication has returned ALLOW, a sibling DENY cannot pull the compound back. A policy written as "the unknown case implies allow, or else deny" still admits when the evidence is missing.

`IMPLIES(D, U) = A` is the other fail-open cell. A known refusal in the antecedent plus an unknown consequent is also not an authorization.

## 4. The mandatory evidence-completeness gate

`k3Implies` keeps the Kleene table, including the two fail-open cells, so the table can be tested. It is not the admission export.

`k3ImpliesRequiringEvidence(a, b, evidenceComplete)`:

1. If `a` or `b` is outside `{-1, 0, 1}`, return UNKNOWN.
2. If `evidenceComplete` is outside `{0, 1}`, return UNKNOWN.
3. Let `L = IMPLIES(a, b)` on the Kleene table.
4. If `evidenceComplete` is not `1`, return `AND(UNKNOWN, L)`.
5. If `L` is DENY, return DENY.
6. If `a` is UNKNOWN or `b` is UNKNOWN, return UNKNOWN.
7. Otherwise return `L`.

Step 4 is the evidence gate. Step 5 keeps a recorded DENY. Step 6 is the fail-closed refusal to lift UNKNOWN, so the two Kleene fail-open cells stay non-ALLOW even when the completeness bit is `1`.

### 4.1 Missing evidence never returns ALLOW

`AND(UNKNOWN, L)` is ALLOW only when both sides are ALLOW. The left side is UNKNOWN, so the conjunction is not ALLOW.

- If `L` is ALLOW, the result is UNKNOWN.
- If `L` is UNKNOWN, the result is UNKNOWN.
- If `L` is DENY, the result is DENY.

The decided admissions `IMPLIES(DENY, DENY)`, `IMPLIES(DENY, ALLOW)`, and `IMPLIES(ALLOW, ALLOW)` are all Kleene ALLOW. With `evidenceComplete = 0` they become UNKNOWN. A missing snapshot cannot authorize a classically valid implication either.

### 4.2 `(UNKNOWN => ALLOW) OR DENY`

`k3UnknownImpliesAllowOrDeny` evaluates `k3ImpliesRequiringEvidence(UNKNOWN, ALLOW, evidenceComplete) OR DENY`.

- `evidenceComplete = 0`: step 4 returns `AND(UNKNOWN, ALLOW) = UNKNOWN`. Then `UNKNOWN OR DENY = UNKNOWN`.
- `evidenceComplete = 1`: step 6 sees the UNKNOWN antecedent and returns UNKNOWN. Then `UNKNOWN OR DENY = UNKNOWN`.
- `evidenceComplete` outside `{0, 1}`: step 2 returns UNKNOWN. Then `UNKNOWN OR DENY = UNKNOWN`.

None of these is ALLOW. The bare compound's ALLOW came from using Kleene `IMPLIES` as the admission result before the evidence gate. The DENY disjunct never gets an ALLOW input once the gate has run.

### 4.3 What complete, decided evidence may return

When `evidenceComplete = 1` and both operands are decided, the four classical rows remain:

| a | b | admission |
|---|---|---|
| DENY | DENY | ALLOW |
| DENY | ALLOW | ALLOW |
| ALLOW | DENY | DENY |
| ALLOW | ALLOW | ALLOW |

`ALLOW => DENY` stays DENY with or without the completeness bit, because step 4 preserves DENY and step 5 returns DENY.

## 5. Algebra checked by the module tests

The tests lock all nine pairs of `AND`, `OR`, `IMPLIES`, `IFF`, and `XOR`, the three `NOT` rows, the 27-element `ANY3` and `ALL3` folds, and the empty-count refusal. Out-of-domain probes include `-2`, `2`, `-128`, `2147483647`, and `-2147483648`.

`k3ImpliesRequiringEvidence` is UNKNOWN for every pair in `{-1, 0, 1}` when `evidenceComplete` is in `{2, -2, -128, 3, -3, 7, 2147483647, -2147483648}`, including `(ALLOW, DENY)`. An antecedent or consequent in `{2, -2, -128, 7, 2147483647, -2147483648}`, crossed with a partner in `{-1, 0, 1}` and with evidence `0` or `1`, is UNKNOWN. `k3UnknownImpliesAllowOrDeny` is UNKNOWN for that same out-of-domain evidence set.

Anti-vacuity mutants, each recompiled, must fail a locked probe:

- Dropping the `evidenceComplete != 1` guard lets `IMPLIES(DENY, DENY)` admit when evidence is missing.
- Widening that guard from `!= 1` to `< 0` lets the same missing-evidence row admit.
- Dropping the domain bounds in `k3DomainOk` lets `AND(2, ALLOW)` return ALLOW.
- Swapping `AND` for `OR` in the evidence gate lets `OR(UNKNOWN, ALLOW)` return ALLOW on a missing-evidence classical admission.
- Widening the evidence bounds from `> 1` / `< 0` to `> 2` / `< -2` lets `(ALLOW, DENY)` with evidence `2` return DENY.
- Dropping `evidenceComplete > 1` does the same for evidence `2`.
- Dropping `evidenceComplete < 0` lets `(ALLOW, DENY)` with evidence `-2` return DENY.
- Dropping the gate's operand domain checks together with the `k3Implies` domain checks lets antecedent `2` and consequent ALLOW with complete evidence return ALLOW.
- Dropping both decided-operand checks re-admits `IMPLIES(UNKNOWN, ALLOW)` when evidence is complete.
- Replacing `evidenceComplete != 1` with `< 1` does not change behaviour while `evidenceComplete > 1` still returns UNKNOWN. Dropping that upper return as well lets `IMPLIES(DENY, DENY)` admit at evidence `2`. The suite kills that combined edit.

This document records those equalities. It is not production clearance.