# Signed K3 operations under review

The Galerina source [checked-wire.fungi](../../packages/fungi/core/k3-derived-ops/src/checked-wire.fungi) defines the decisions. Its ten pure flows have no effects. A successful computation provides evidence only. No owner, release, storage or dispatch path consumes this review module. The historical derived-operator module keeps its own ABI and pin.

## Evidence and enforcement

The wire values are DENY (−1), UNKNOWN (−128) and ALLOW (+1). Zero is invalid. Validate the source type and exact signed width before any narrowing or WebAssembly call. The flows see only the resulting Int32. They cannot detect earlier truncation or manufacture independent evidence. Only +1 in each of verdict, entitlement and effect passes the separate enforcement test. Every other combination exits at −1.

| Pair operation | Definite false | Missing evidence |
| --- | --- | --- |
| 1 · XOR | Equal known operands | UNKNOWN |
| 2 · XNOR | Different known operands | UNKNOWN |
| 3 · Implication | ALLOW implies DENY | UNKNOWN |

Malformed inputs, unsupported operations and a denied completeness witness refuse. A definitely false result stays DENY even when the completeness witness is UNKNOWN. Both operands must be known before returning a positive result. Bare implication gives a positive answer for DENY implying UNKNOWN and UNKNOWN implying ALLOW. Both cases here preserve UNKNOWN and the enforcement test returns −1.

## Exactly one

Start a private fold with cursor 10. Supply the declared length from 1 through 4,096 and consecutive zero-based positions. Finish with the processed count and the same length. After each step the cursor is `131072 × length + 16 × processed + tag`. Only framing uses arithmetic. The prefix before the final addition is at most 536,936,432. The largest resulting cursor is 536,936,462.

| Tag | Prefix | Result at completion |
| --- | --- | --- |
| 10 | All DENY | DENY |
| 11 | One ALLOW and all remaining DENY | ALLOW |
| 12 | At least two ALLOW | DENY even if other inputs are UNKNOWN |
| 13 | No ALLOW and some UNKNOWN | UNKNOWN |
| 14 | One ALLOW and some UNKNOWN | UNKNOWN |

An illegal transition returns −1. Further steps cannot recover from it. Empty, incomplete, oversized and inconsistently framed sequences refuse. A caller can invent a plausible cursor or restart a fold. Only a trusted caller that keeps the entire fold private can establish that every input was consumed. This state has no identity, freshness or authentication property.

## Digital and optical inputs

For one active digital lane the pair (positive, negative) accepts 10, 01 and 00. They decode to ALLOW, DENY and UNKNOWN. The shape check distinguishes a legitimate negative from a malformed lane. Collision 11, non-bits and nonzero padding fail. Check every lane and all padding before consuming a frame.

In the synthetic optical model, a confirmed violation of encoding, validity, freshness or profile denies. Missing or unreadable witnesses preserve UNKNOWN. With positive witnesses only 10 and 01 are decisive. Simultaneous or absent light stays UNKNOWN. Calibration, thresholds, hardware timing, erasure, isolation and physical provenance remain unverified.

## Reproduction

From a prepared checkout run the strict source check and the [executable tests](../../packages/fungi/core/k3-derived-ops/tests/checked-wire.test.mjs).

```sh
node galerina.mjs check packages/fungi/core/k3-derived-ops/src/checked-wire.fungi --strict-types --strict-governance
node --test packages/fungi/core/k3-derived-ops/tests/checked-wire.test.mjs
```

The suite compares repeated compiler output, all 29,523 canonical vectors of lengths one through nine, selected longer boundaries, damaged frames, separate enforcement, synthetic observations and 16 compiled mutations. It compares the earlier pinned module only on overlapping canonical pair cases. No claim covers all long vectors, a native narrower integer ABI or a deployed implementation.
