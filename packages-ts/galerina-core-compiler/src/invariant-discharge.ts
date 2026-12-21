// ─────────────────────────────────────────────────────────────────────────────
// invariant-discharge.ts — the ONE static-discharge oracle for governance `ensure`
// invariants, shared by the governance-verifier (which RECORDS the discharge) and the
// WAT emitter (which ELIDES a discharged gate). S2 fuller-A / RD-0456 Tri-Fuse: a single
// witness.
//
// Before this module there were TWO constant-fold implementations — the verifier's
// `tryStaticEval` and the emitter's `tryConstantFold` — that could DRIFT: if the emitter
// proved an operand the verifier did not, it could elide a gate the verifier never blessed
// (fail-OPEN); if the verifier proved one the emitter did not, a statically-false invariant
// might slip past the emitter to a runtime trap. R&D (KB `f86155b`) named this the
// "two-oracles-drift trap". This module makes drift IMPOSSIBLE by construction: both sides
// call `foldStaticVerdict`, so they cannot disagree about what is a proven constant.
//
// The fold is deliberately conservative — a constant boolean, a comparison of two numeric
// literals, or the negation of a constant boolean, and nothing else. It NEVER folds a
// runtime-dependent operand, so an elided gate is ALWAYS a proven constant and UNKNOWN ⇒ 0
// ⇒ keep the runtime gate (fail-CLOSED). The richer lattice (escape-analysis, manifest-
// proven targets, effect/grant — RD-0456 full-A) plugs in HERE later; until then the trit
// is exactly what a constant-fold can prove, and both consumers see the same trit.
//
// Interval certificates are a separate re-checker at the bottom of this file.
// They do not widen foldStaticVerdict. A solver claim is not an elision. The
// only elision trit is +1, and only when the trusted recomputation, the claim,
// the certificate binding, and an actual re-check all agree. UNKNOWN stays 0.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash } from "node:crypto";
import type { AstNode } from "./parser.js";

/** The static-discharge trit: +1 = proven-ALLOW (constant true) · -1 = proven-DENY (constant
 *  false) · 0 = unknown (not a constant — keep the runtime gate, fail-closed). This is the
 *  per-operand trit lattice: ALLOW ⇒ elide (min-identity) · DENY ⇒ collapse (FUNGI-INV-001) ·
 *  UNKNOWN ⇒ keep the gate. */
export type StaticVerdict = 1 | 0 | -1;

/** Flatten a governance conjunction (`&&`/`and`, which lowers to K3 min / bitwise-and; `true`
 *  is the identity of both) into its operand list; a non-conjunction returns `[expr]`.
 *  `a && b && c` (left-assoc nested binaryExpr) → `[a, b, c]`, so each operand folds alone. */
export function flattenGovernanceConjunction(expr: AstNode): AstNode[] {
  if (expr.kind === "binaryExpr" && (expr.value === "&&" || expr.value === "and") && expr.children?.length === 2) {
    return [...flattenGovernanceConjunction(expr.children[0]!), ...flattenGovernanceConjunction(expr.children[1]!)];
  }
  return [expr];
}

/** The ONE constant-fold static oracle. Returns the discharge trit for `expr`:
 *  +1 if it provably evaluates to true, -1 if provably false, 0 if it is not a constant.
 *  Superset of the historical `tryStaticEval`/`tryConstantFold` (bool literal · numeric-literal
 *  comparison · negation of a bool literal) — the union of what both sides proved, so neither
 *  consumer loses a case and both now agree on every case. */
export function foldStaticVerdict(expr: AstNode): StaticVerdict {
  // Strong-Kleene conjunction is false when any operand is false, even when
  // another operand is runtime-dependent.  Resolve that annihilator here so
  // the verifier reports FUNGI-INV-001 for `false && x` exactly as the emitter
  // removes the same dead gate.  A conjunction with no false operand remains
  // unknown unless every operand is statically true.
  if (expr.kind === "binaryExpr" && (expr.value === "&&" || expr.value === "and") && expr.children?.length === 2) {
    const operands = flattenGovernanceConjunction(expr);
    let allAllow = true;
    for (const operand of operands) {
      const verdict = foldStaticVerdict(operand);
      if (verdict === -1) return -1;
      if (verdict !== 1) allAllow = false;
    }
    return allAllow ? 1 : 0;
  }
  // ensure true / ensure false
  if (expr.kind === "boolLiteral") return expr.value === "true" ? 1 : -1;
  // ensure <numLit> <cmp> <numLit>   (5 > 0, 0 == 0, …)
  if (expr.kind === "binaryExpr" && expr.children?.length === 2) {
    const l = expr.children[0], r = expr.children[1];
    if (l?.kind === "numberLiteral" && r?.kind === "numberLiteral") {
      // Audit #02: exact BigInt integer comparison only — never IEEE-754 parseFloat (loses precision above 2^53).
      const lRaw = typeof l.value === "string" ? l.value.replace(/_/g, "").trim() : "";
      const rRaw = typeof r.value === "string" ? r.value.replace(/_/g, "").trim() : "";
      if (!/^[+-]?\d+$/.test(lRaw) || !/^[+-]?\d+$/.test(rRaw)) return 0;
      const lv = BigInt(lRaw), rv = BigInt(rRaw);
      switch (expr.value) {
        case ">":  return lv >  rv ? 1 : -1;
        case "<":  return lv <  rv ? 1 : -1;
        case ">=": return lv >= rv ? 1 : -1;
        case "<=": return lv <= rv ? 1 : -1;
        case "==": return lv === rv ? 1 : -1;
        case "!=": return lv !== rv ? 1 : -1;
      }
    }
  }
  // ensure !<boolLit>   (the verifier already proved this; the emitter now agrees — one oracle)
  if (expr.kind === "unaryExpr" && expr.value === "!" && expr.children?.[0]?.kind === "boolLiteral") {
    return expr.children[0].value === "true" ? -1 : 1; // !true = false = -1 · !false = true = +1
  }
  return 0; // unknown → keep the gate (fail-closed)
}

/** A per-operand static-discharge record for one `ensure` conjunction — the structured form
 *  the governance-verifier records on its result (`{operandIdx, staticVerdict}`), stable and
 *  typed rather than string-parsed. */
export interface OperandDischarge {
  readonly operandIdx: number;
  readonly staticVerdict: StaticVerdict;
}

/** Decompose an `ensure` expression into its conjunction operands and fold each — the
 *  structured per-operand discharge. Operand order matches `flattenGovernanceConjunction`. */
export function dischargeEnsureOperands(expr: AstNode): readonly OperandDischarge[] {
  return flattenGovernanceConjunction(expr).map((operand, operandIdx) => ({
    operandIdx,
    staticVerdict: foldStaticVerdict(operand),
  }));
}

/** Closed schema for one untrusted inclusive interval claim. */
export const INTERVAL_CERTIFICATE_SCHEMA = "galerina.k3.interval-certificate.v1";

const INTERVAL_OBLIGATIONS = ["lt", "le", "gt", "ge"] as const;
const CERT_KEYS = ["schema", "obligation", "lo", "hi", "bound", "claimed", "digest"] as const;

export type IntervalObligation = (typeof INTERVAL_OBLIGATIONS)[number];
export type TrapDisposition = "elide" | "error" | "keep";

export interface IntervalRecheck {
  readonly certBound: 0 | 1;
  readonly trusted: StaticVerdict;
  readonly claim: StaticVerdict;
}

/** 1 when `v` is an internal K3 code. 0 for every other number, including wire -128. */
export function tokenInDomain(v: number): 0 | 1 {
  if (typeof v !== "number" || !Number.isInteger(v)) return 0;
  if (v > 1) return 0;
  if (v < -1) return 0;
  return 1;
}

/**
 * Canonical integer text: `0`, or an optional minus and digits with no
 * leading zero. `+1`, `-0`, `01`, and any non-digit are not canonical.
 */
export function canonicalInteger(text: string): bigint | null {
  if (typeof text !== "string") return null;
  if (!/^(0|-?[1-9][0-9]*)$/.test(text)) return null;
  return BigInt(text);
}

/** Trusted inclusive-interval comparison. An inverted interval is UNKNOWN, not a compile error. */
export function intervalVerdict(obligation: string, lo: bigint, hi: bigint, bound: bigint): StaticVerdict {
  if (lo > hi) return 0;
  if (obligation === "lt") {
    if (hi < bound) return 1;
    if (lo >= bound) return -1;
    return 0;
  }
  if (obligation === "le") {
    if (hi <= bound) return 1;
    if (lo > bound) return -1;
    return 0;
  }
  if (obligation === "gt") {
    if (lo > bound) return 1;
    if (hi <= bound) return -1;
    return 0;
  }
  if (obligation === "ge") {
    if (lo >= bound) return 1;
    if (hi < bound) return -1;
    return 0;
  }
  return 0;
}

/** SHA-256 hex of the canonical certificate preimage. The digest is not authority by itself. */
export function intervalCertificateDigest(obligation: string, lo: string, hi: string, bound: string, claimed: number): string {
  const preimage = [INTERVAL_CERTIFICATE_SCHEMA, obligation, lo, hi, bound, String(claimed)].join("\n");
  return createHash("sha256").update(preimage, "utf8").digest("hex");
}

function isPlainData(value: unknown): value is object {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readOwnString(obj: object, key: string): string | null {
  if (!Object.hasOwn(obj, key)) return null;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (desc === undefined || desc.get !== undefined || desc.set !== undefined) return null;
  if (!Object.prototype.hasOwnProperty.call(desc, "value")) return null;
  if (typeof desc.value !== "string") return null;
  return desc.value;
}

function readOwnClaim(obj: object): StaticVerdict | null {
  if (!Object.hasOwn(obj, "claimed")) return null;
  const desc = Object.getOwnPropertyDescriptor(obj, "claimed");
  if (desc === undefined || desc.get !== undefined || desc.set !== undefined) return null;
  if (!Object.prototype.hasOwnProperty.call(desc, "value")) return null;
  if (desc.value === -1 || desc.value === 0 || desc.value === 1) return desc.value;
  return null;
}

/**
 * Recompute one certificate. Malformed, non-canonical, inverted, or
 * digest-mismatched input is not a proof (`certBound` 0). The trusted trit is
 * still the recomputation when the integers and obligation parse.
 */
export function certificateBinding(input: unknown): IntervalRecheck {
  const unbound: IntervalRecheck = { certBound: 0, trusted: 0, claim: 0 };
  if (!isPlainData(input)) return unbound;
  const keys = Object.keys(input);
  if (keys.length !== CERT_KEYS.length) return unbound;
  for (const key of keys) {
    if (!CERT_KEYS.includes(key as (typeof CERT_KEYS)[number])) return unbound;
  }
  const schema = readOwnString(input, "schema");
  const obligation = readOwnString(input, "obligation");
  const loText = readOwnString(input, "lo");
  const hiText = readOwnString(input, "hi");
  const boundText = readOwnString(input, "bound");
  const digest = readOwnString(input, "digest");
  const claim = readOwnClaim(input);
  if (schema === null || obligation === null || loText === null || hiText === null || boundText === null || digest === null || claim === null) {
    return unbound;
  }
  if (schema !== INTERVAL_CERTIFICATE_SCHEMA) return unbound;
  const knownObligation = INTERVAL_OBLIGATIONS.some((name) => name === obligation);
  const lo = canonicalInteger(loText);
  const hi = canonicalInteger(hiText);
  const bound = canonicalInteger(boundText);
  const trusted = knownObligation && lo !== null && hi !== null && bound !== null
    ? intervalVerdict(obligation, lo, hi, bound)
    : 0;
  if (!knownObligation || lo === null || hi === null || bound === null) {
    return { certBound: 0, trusted, claim };
  }
  const expected = intervalCertificateDigest(obligation, loText, hiText, boundText, claim);
  const digestOk = digest.length === expected.length && digest === expected;
  const certBound: 0 | 1 = digestOk && lo <= hi ? 1 : 0;
  return { certBound, trusted, claim };
}

/**
 * Elision trit for five tokens. Out-of-domain input is UNKNOWN before a DENY
 * sibling is used. +1 only when every proof token agrees. -1 only when the
 * trusted recomputation is DENY and every token is in domain. A solver claim
 * with no re-check stays UNKNOWN. `unproved` of 1 is the refused bypass.
 */
export function dischargeElision(
  trusted: number,
  claim: number,
  certBound: number,
  rechecked: number,
  unproved: number,
): StaticVerdict {
  if (tokenInDomain(trusted) !== 1) return 0;
  if (tokenInDomain(claim) !== 1) return 0;
  if (tokenInDomain(certBound) !== 1) return 0;
  if (tokenInDomain(rechecked) !== 1) return 0;
  if (tokenInDomain(unproved) !== 1) return 0;
  if (trusted === 0) return 0;
  if (trusted === -1) return -1;
  if (claim !== 1) return 0;
  if (certBound !== 1) return 0;
  if (rechecked !== 1) return 0;
  if (unproved === 1) return 0;
  if (unproved !== -1) return 0;
  return 1;
}

/** The untrusted solver answer never stands alone. There is no unproved mode. */
export function elisionFromSolverClaim(claim: number): 0 {
  if (tokenInDomain(claim) !== 1) return 0;
  return 0;
}

/** Combine the certificate re-check with the token gate. */
export function dischargeCertifiedInterval(input: unknown, rechecked: number, unproved: number): StaticVerdict {
  const bound = certificateBinding(input);
  return dischargeElision(bound.trusted, bound.claim, bound.certBound, rechecked, unproved);
}

/** True only for a proved ALLOW, and never when an unproved bypass was requested. */
export function mayElideRuntimeTrap(verdict: number, options?: { readonly unproved?: boolean }): boolean {
  if (options !== undefined && options.unproved === true) return false;
  return verdict === 1;
}

/** Shared ensure-elision predicate. Anything other than exactly +1 or -1 keeps the runtime trap. */
export function runtimeTrapDisposition(verdict: number): TrapDisposition {
  if (verdict === 1) return "elide";
  if (verdict === -1) return "error";
  return "keep";
}
