# Later compiler and device work

Design review only, 22 December 2026. The [language and GPU queue](../TODO.md#L67), [Rattle review](../ROADMAP.md#L358) and [memory ledger](../../governance/status-ledger.json#L48) stay open. No compiler frontend, solver, GPU dispatch or check removal is activated. Production remains `.fungi → Galerina GIR → SLIDE`. Lyth-Weaver supplies evidence. Rust/VOK remains separate verification.

## Canonical GIR v2 and a possible C frontend

1. Define a versioned language-neutral record. Bind source identity and frontend version to the canonical program, width, signedness, exact range, effects, bounded successors, owner identity, lifetime, cleanup obligations and proof version. Give every exit an explicit disposition. Preserve evidence separately from the action taken.
2. Reject an unknown version, duplicate field, missing successor, invalid bitplane, unjustified cast or undeclared effect before allocation. Every branch and loop needs an exit, including budget exhaustion. Malformed input denies. Unresolved proof withholds with −1 while preserving UNKNOWN.
3. Compare a tiny deterministic i32 subset with paired Galerina examples. A future Clang-based frontend would emit the same representation only after rejecting unchecked casts, overflow, uninitialised reads and unbounded control flow. Start with scalars. Add bounded loops, arrays and structures only after differential review. Require handles with owner, epoch, allocation, generation and bounds before considering pointer lifetimes.
4. Give each frontend its own evidence adapter and explicitly version the issuer. Do not reuse another frontend's proof. Require the same SLIDE results, reasons, effects and final ownership state on the reference pairs. Source compatibility does not imply binary compatibility.

## Passive shaping, Phase 23 and Tier 3

| Stage | Candidate work | Independent refusal test |
| --- | --- | --- |
| Existing scalar and optional SIMD | Keep an exact scalar comparison. Represent transient vector lanes with positive and negative bitplanes. Preserve stored verdict integrity and canonical wire conversion. | Substitute an invalid lane, padding bit, stale generation or unsupported width. No partial batch may escape. |
| Passive shaping | Describe layout, byte lengths, bounded chunk size, cancellation and expected work. The planner may propose a layout only. | Reject an overflow, missing cleanup owner, ambiguous telemetry or untrusted dispatch budget. |
| Phase 23 WGSL/WebGPU | Compare the same small deterministic arrays against the scalar reference before considering any device run. Include readback, device loss, wipe and restart in the lifecycle. | Reject a late result or lost device. Keep charges quarantined while custody or erasure remains uncertain. |
| Tier 3 tensor work | Restrict approximate arithmetic to reviewed numerical tasks with explicit error budgets. Preserve exact policy decisions and a separate verification path. | Reject incorrect scale, shape, bounds, precision or uncertainty in a policy input. No numerical tolerance can turn UNKNOWN into authority. |

The [hardware review](memory-s11-review-2026-12-22.md) still lacks per-device custody evidence. The [host cross-product](memory-verification-register-2026-12-22.md) runs without dispatch. It cannot qualify physical equipment.

## Rattle priorities

- **P1.** An untrusted interval or relational solver can propose a certificate. A small checker must re-derive each bound for the exact operation, signed width, branch, memory generation, policy and code identity. Plant an incorrect bound and change a generation after the proposal. A failed proof must preserve all runtime checks. No check removal before #13 and separate approval.
- **P2.** A single-flow diagnostic mode can show its dependency closure and a concrete counterexample. It cannot issue a whole-program receipt. Compare scalar replacement, dense switches and temporary arrays with the original, including all refusal exits, cleanup paths and peak owned storage.
- **P3.** Maintain separately implemented references and versioned positive, negative and ambiguous cases. Compare before and after lowering. Record unsupported profiles as UNKNOWN, separate disagreements by reason and require unchanged effects, cleanup and post-state. Use the references early as test evidence even while optimisation work stays paused.

The decisive integration test remains one protected operation traversing [RD-1413 through RD-1415](memory-rd-1413-1415-release-review.md). The synthetic release remains indeterminate.
