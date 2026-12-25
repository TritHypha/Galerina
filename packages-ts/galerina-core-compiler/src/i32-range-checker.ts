// =============================================================================
// Galerina K3 i32 Interval/Range Overflow Checker & Re-Check-Gated Repair Proposals
//
// TS-FREEZE EXCEPTION (owner-approved 2026-12-19, t1194s5790):
//   Phillip approved placing this K3 interval/range overflow checker and the
//   WASM trap-reason register directly inside packages-ts/galerina-core-compiler/src
//   so direct compiler callers (such as standalone .fungi -> WASM builds) get
//   compile-time overflow diagnostics and structured trap reasons automatically.
//
// Zero-trust & KB alignment:
//   - RD-0239: checked math fails closed; definite overflow is a compile ERROR
//     (never an ignorable warning); runtime traps stay 100% intact.
//   - RD-1003: interval reasoning returns UNKNOWN when a range straddles a
//     boundary — never false certainty. Unanalysed/unbounded Int defaults to
//     [INT32_MIN, INT32_MAX] (never silently safe).
//   - RD-0702 / RD-0755 / RD-0438: candidate repairs are proposed only, never
//     silently applied; facts/guard proposals ride computeAutoFix's re-check
//     gate; integer-width changes (Int -> Int64) are authority-lane proposals
//     requiring explicit owner approval (never auto-applied).
// =============================================================================

import type { AstNode, SourceLocation } from "./parser.js";
import type { TypeDiagnostic } from "./type-checker.js";
import { computeAutoFix, type FixEdit, type AutoFixOutcome } from "./fix-edit.js";

export const I32_MIN_BIG = -2147483648n;
export const I32_MAX_BIG = 2147483647n;

export const FUNGI_INT_OVF_DEFINITE = "FUNGI-INT-OVF-001" as const;
export const FUNGI_INT_OVF_UNPROVEN = "FUNGI-INT-OVF-002" as const;

export interface IntInterval {
  readonly min: bigint;
  readonly max: bigint;
}

export type OverflowVerdict = "ALLOW" | "DENY" | "UNKNOWN";
export type OverflowOp = "+" | "-" | "*" | "/" | "neg";

export interface OverflowRepairProposal {
  readonly kind: "guard-insertion" | "width-widening";
  readonly requiresOwnerApproval: boolean;
  readonly summary: string;
  readonly explain: string;
  readonly fixEdit?: FixEdit;
}

export interface I32OverflowDiagnostic extends TypeDiagnostic {
  readonly verdict: "DENY" | "UNKNOWN";
  readonly flowName: string;
  readonly operation: OverflowOp;
  readonly inferredRange: IntInterval;
  readonly proposals: readonly OverflowRepairProposal[];
}

export interface I32RangeCheckOptions {
  readonly strictUnknownAsError?: boolean;
}

export interface I32UncoveredExpression {
  readonly flowName: string;
  readonly kind: string;
  readonly location?: SourceLocation;
}

export interface I32RangeCheckResult {
  readonly diagnostics: readonly I32OverflowDiagnostic[];
  readonly definiteOverflowCount: number;
  readonly unprovenOverflowCount: number;
  /** Audit #03: explicit analysis coverage; UNKNOWN whenever any unsupported expression was encountered in an integer-arithmetic context. */
  readonly analysisCoverage: "COMPLETE" | "UNKNOWN";
  readonly uncoveredExpressionCount: number;
  readonly uncoveredExpressions: readonly I32UncoveredExpression[];
}

const FULL_I32: IntInterval = Object.freeze({ min: I32_MIN_BIG, max: I32_MAX_BIG });

function clampI32(iv: IntInterval): IntInterval {
  const min = iv.min < I32_MIN_BIG ? I32_MIN_BIG : iv.min > I32_MAX_BIG ? I32_MAX_BIG : iv.min;
  const max = iv.max < I32_MIN_BIG ? I32_MIN_BIG : iv.max > I32_MAX_BIG ? I32_MAX_BIG : iv.max;
  return min <= max ? { min, max } : FULL_I32;
}

function intersect(a: IntInterval, b: IntInterval): IntInterval | undefined {
  const min = a.min > b.min ? a.min : b.min;
  const max = a.max < b.max ? a.max : b.max;
  return min <= max ? { min, max } : undefined;
}

function joinIntervals(a: IntInterval, b: IntInterval): IntInterval {
  return { min: a.min < b.min ? a.min : b.min, max: a.max > b.max ? a.max : b.max };
}

function classifyInterval(iv: IntInterval): OverflowVerdict {
  if (iv.min >= I32_MIN_BIG && iv.max <= I32_MAX_BIG) return "ALLOW";
  if (iv.max < I32_MIN_BIG || iv.min > I32_MAX_BIG) return "DENY";
  return "UNKNOWN";
}

function addInterval(a: IntInterval, b: IntInterval): IntInterval {
  return { min: a.min + b.min, max: a.max + b.max };
}

function subInterval(a: IntInterval, b: IntInterval): IntInterval {
  return { min: a.min - b.max, max: a.max - b.min };
}

function negInterval(a: IntInterval): IntInterval {
  return { min: -a.max, max: -a.min };
}

function mulInterval(a: IntInterval, b: IntInterval): IntInterval {
  const p1 = a.min * b.min;
  const p2 = a.min * b.max;
  const p3 = a.max * b.min;
  const p4 = a.max * b.max;
  let min = p1;
  let max = p1;
  for (const p of [p2, p3, p4]) {
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return { min, max };
}

function divInterval(a: IntInterval, b: IntInterval): IntInterval {
  if (b.min <= 0n && b.max >= 0n) return FULL_I32;
  const q1 = a.min / b.min;
  const q2 = a.min / b.max;
  const q3 = a.max / b.min;
  const q4 = a.max / b.max;
  let min = q1;
  let max = q1;
  for (const q of [q2, q3, q4]) {
    if (q < min) min = q;
    if (q > max) max = q;
  }
  return { min, max };
}

function modInterval(a: IntInterval, b: IntInterval): IntInterval {
  if (b.min <= 0n && b.max >= 0n) return FULL_I32;
  const absMin = b.min < 0n ? -b.min : b.min;
  const absMax = b.max < 0n ? -b.max : b.max;
  const absB = absMin > absMax ? absMin : absMax;
  const bound = absB - 1n;
  if (a.min >= 0n) return { min: 0n, max: bound < a.max ? bound : a.max };
  return { min: -bound, max: bound };
}

function isInt32TypeName(typeName: string | undefined): boolean {
  return typeName === "Int" || typeName === "Int32";
}

function parseDeclNameAndType(value: string | undefined): { name: string; typeName: string | undefined } {
  let rest = (value ?? "").trim();
  if (rest.startsWith("unsafe ")) rest = rest.slice("unsafe ".length).trim();
  else if (rest.startsWith("safe ")) rest = rest.slice("safe ".length).trim();
  const idx = rest.indexOf(":");
  if (idx === -1) return { name: rest, typeName: undefined };
  return { name: rest.slice(0, idx).trim(), typeName: rest.slice(idx + 1).trim() };
}

function parseIntLiteral(node: AstNode): bigint | undefined {
  if (node.kind === "numberLiteral") {
    const raw = (node.value ?? "").replace(/_/g, "");
    if (!/^[0-9]+$/.test(raw)) return undefined;
    try { return BigInt(raw); } catch { return undefined; }
  }
  if (node.kind === "unaryExpr" && node.value === "-" && node.children?.[0]?.kind === "numberLiteral") {
    const inner = parseIntLiteral(node.children[0]!);
    return inner !== undefined ? -inner : undefined;
  }
  return undefined;
}

interface EnvState {
  vars: Map<string, IntInterval>;
  nonIntVars: Set<string>;
  leRelations: Map<string, Set<string>>;
}

function cloneEnv(env: EnvState): EnvState {
  const le = new Map<string, Set<string>>();
  for (const [k, s] of env.leRelations) le.set(k, new Set(s));
  return { vars: new Map(env.vars), nonIntVars: new Set(env.nonIntVars), leRelations: le };
}

function addLeRelation(env: EnvState, lo: string, hi: string): void {
  if (lo === hi) return;
  let s = env.leRelations.get(lo);
  if (!s) { s = new Set<string>(); env.leRelations.set(lo, s); }
  s.add(hi);
}

function clearRelationsFor(env: EnvState, name: string): void {
  env.leRelations.delete(name);
  for (const s of env.leRelations.values()) s.delete(name);
}

function propagateLeBounds(env: EnvState): void {
  for (const [a, hiSet] of env.leRelations) {
    const aIv = env.vars.get(a);
    if (!aIv) continue;
    for (const b of hiSet) {
      const bIv = env.vars.get(b);
      if (!bIv) continue;
      if (aIv.max > bIv.max) {
        const next = intersect(aIv, { min: I32_MIN_BIG, max: bIv.max });
        if (next) env.vars.set(a, next);
      }
      if (bIv.min < aIv.min) {
        const next = intersect(bIv, { min: aIv.min, max: I32_MAX_BIG });
        if (next) env.vars.set(b, next);
      }
    }
  }
}

function joinEnvs(a: EnvState, b: EnvState): EnvState {
  const vars = new Map<string, IntInterval>();
  for (const [k, ivA] of a.vars) {
    const ivB = b.vars.get(k);
    if (ivB) vars.set(k, joinIntervals(ivA, ivB));
  }
  const nonIntVars = new Set<string>();
  for (const k of a.nonIntVars) if (b.nonIntVars.has(k)) nonIntVars.add(k);
  const leRelations = new Map<string, Set<string>>();
  for (const [k, sA] of a.leRelations) {
    const sB = b.leRelations.get(k);
    if (!sB) continue;
    const both = new Set<string>();
    for (const v of sA) if (sB.has(v)) both.add(v);
    if (both.size > 0) leRelations.set(k, both);
  }
  return { vars, nonIntVars, leRelations };
}

function blockAlwaysReturns(block: AstNode | undefined): boolean {
  if (!block || block.kind !== "block") return false;
  for (const s of block.children ?? []) {
    if (s.kind === "returnStmt") return true;
    if (s.kind === "ifStmt" && s.children && s.children.length >= 3) {
      if (blockAlwaysReturns(s.children[1]) && blockAlwaysReturns(s.children[2])) return true;
    }
  }
  return false;
}

function narrowByCondition(env: EnvState, cond: AstNode | undefined, negate: boolean): void {
  if (!cond || cond.kind !== "binaryExpr") return;
  let op = cond.value ?? "";
  if (negate) {
    const flip: Record<string, string> = { "<": ">=", "<=": ">", ">": "<=", ">=": "<", "==": "!=", "!=": "==" };
    op = flip[op] ?? "";
  }
  if (!op) return;
  const lhs = cond.children?.[0];
  const rhs = cond.children?.[1];
  if (!lhs || !rhs) return;

  if (lhs.kind === "identifier" && typeof lhs.value === "string") {
    const vName = lhs.value;
    const lit = parseIntLiteral(rhs);
    if (lit !== undefined && env.vars.has(vName)) {
      const cur = env.vars.get(vName)!;
      let bound: IntInterval | undefined = undefined;
      if (op === "<") bound = { min: I32_MIN_BIG, max: lit - 1n };
      else if (op === "<=") bound = { min: I32_MIN_BIG, max: lit };
      else if (op === ">") bound = { min: lit + 1n, max: I32_MAX_BIG };
      else if (op === ">=") bound = { min: lit, max: I32_MAX_BIG };
      else if (op === "==") bound = { min: lit, max: lit };
      if (bound) {
        const next = intersect(cur, bound);
        if (next) env.vars.set(vName, next);
      }
      propagateLeBounds(env);
      return;
    }
    if (rhs.kind === "identifier" && typeof rhs.value === "string") {
      const rName = rhs.value;
      const lIv = env.vars.get(vName);
      const rIv = env.vars.get(rName);
      if (lIv && rIv) {
        if (op === "<=" || op === "<") {
          addLeRelation(env, vName, rName);
          const cap = op === "<" ? rIv.max - 1n : rIv.max;
          const nextL = intersect(lIv, { min: I32_MIN_BIG, max: cap });
          if (nextL) env.vars.set(vName, nextL);
          const floor = op === "<" ? lIv.min + 1n : lIv.min;
          const nextR = intersect(rIv, { min: floor, max: I32_MAX_BIG });
          if (nextR) env.vars.set(rName, nextR);
        } else if (op === ">=" || op === ">") {
          addLeRelation(env, rName, vName);
          const floor = op === ">" ? rIv.min + 1n : rIv.min;
          const nextL = intersect(lIv, { min: floor, max: I32_MAX_BIG });
          if (nextL) env.vars.set(vName, nextL);
          const cap = op === ">" ? lIv.max - 1n : lIv.max;
          const nextR = intersect(rIv, { min: I32_MIN_BIG, max: cap });
          if (nextR) env.vars.set(rName, nextR);
        }
        propagateLeBounds(env);
      }
      return;
    }
  }
  if (rhs.kind === "identifier" && typeof rhs.value === "string") {
    const lit = parseIntLiteral(lhs);
    if (lit !== undefined) {
      const swap: Record<string, string> = { "<": ">", "<=": ">=", ">": "<", ">=": "<=", "==": "==", "!=": "!=" };
      const swappedOp = swap[op];
      if (swappedOp) {
        narrowByCondition(env, { kind: "binaryExpr", value: swappedOp, children: [rhs, lhs] }, false);
      }
    }
  }
}

function collectAssignedVars(node: AstNode, out: Set<string>): void {
  if (node.kind === "assignStmt" && typeof node.value === "string") out.add(node.value);
  for (const c of node.children ?? []) collectAssignedVars(c, out);
}

interface MonotonicShrinkInfo {
  ok: boolean;
  minFloor: bigint;
  maxFloor: bigint;
  unconditionalDivConst: bigint | undefined;
  divCount: number;
  hasConditionalDiv: boolean;
  hasEarlyExit: boolean;
}

function isMonotonicNonNegShrink(block: AstNode, varName: string): MonotonicShrinkInfo {
  let ok = true;
  let minFloor = 0n;
  let maxFloor = 0n;
  let unconditionalDivConst: bigint | undefined = undefined;
  let divCount = 0;
  let hasConditionalDiv = false;
  let hasEarlyExit = false;

  function walk(n: AstNode, inConditional: boolean): void {
    if (!ok) return;
    const k = n.kind as string;
    if (k === "breakStmt" || k === "continueStmt" || k === "returnStmt") {
      hasEarlyExit = true;
      minFloor = 0n;
      return;
    }
    if (n.kind === "assignStmt" && n.value === varName) {
      const rhs = n.children?.[0];
      if (rhs && rhs.kind === "binaryExpr" && rhs.value === "/") {
        const a = rhs.children?.[0];
        const b = rhs.children?.[1];
        const c = b ? parseIntLiteral(b) : undefined;
        if (a?.kind === "identifier" && a.value === varName && c !== undefined && c >= 2n) {
          divCount += 1;
          // Any division after a floor clamp invalidates that clamp at iteration exit.
          minFloor = 0n;
          if (!inConditional) unconditionalDivConst = c;
          else hasConditionalDiv = true;
          return;
        }
      }
      ok = false;
      return;
    }
    if (n.kind === "ifStmt") {
      const cond = n.children?.[0];
      const thenBlk = n.children?.[1];
      const elseBlk = n.children?.[2];
      if (
        !elseBlk &&
        cond?.kind === "binaryExpr" &&
        cond.value === "<" &&
        cond.children?.[0]?.kind === "identifier" &&
        cond.children[0].value === varName &&
        thenBlk?.kind === "block" &&
        (thenBlk.children?.length ?? 0) === 1 &&
        thenBlk.children?.[0]?.kind === "assignStmt" &&
        thenBlk.children[0].value === varName
      ) {
        const litCond = cond.children[1] ? parseIntLiteral(cond.children[1]) : undefined;
        const litAssign = thenBlk.children[0].children?.[0] ? parseIntLiteral(thenBlk.children[0].children[0]) : undefined;
        if (litCond !== undefined && litAssign !== undefined && litCond === litAssign && litAssign >= 0n) {
          if (litAssign > maxFloor) maxFloor = litAssign;
          if (!inConditional && !hasEarlyExit && litAssign > minFloor) minFloor = litAssign;
          return;
        }
      }
      if (thenBlk) walk(thenBlk, true);
      if (elseBlk) walk(elseBlk, true);
      return;
    }
    for (const c of n.children ?? []) walk(c, inConditional);
  }

  walk(block, false);
  return { ok, minFloor, maxFloor, unconditionalDivConst, divCount, hasConditionalDiv, hasEarlyExit };
}

function buildProposals(
  op: OverflowOp,
  verdict: "DENY" | "UNKNOWN",
  iv: IntInterval,
  loc: SourceLocation | undefined,
): readonly OverflowRepairProposal[] {
  const proposals: OverflowRepairProposal[] = [];
  const rangeStr = "[" + iv.min.toString() + ", " + iv.max.toString() + "]";
  const baseExplain = verdict === "DENY"
    ? "Operator '" + op + "' has exact inferred interval " + rangeStr + ", which is completely outside signed 32-bit Int [-2147483648, 2147483647] and will always trap at runtime."
    : "Operator '" + op + "' has inferred interval " + rangeStr + ", which straddles signed 32-bit Int [-2147483648, 2147483647]; overflow cannot be ruled out statically.";

  const guardSummary = op === "*"
    ? "Add explicit pre-multiplication bounds or downscaling guards so operands stay within safe i32 product range."
    : op === "neg"
      ? "Guard operand != -2147483648 (INT32_MIN) before unary negation."
      : "Add explicit input/intermediate bounds before '" + op + "' so the result stays within [-2147483648, 2147483647].";

  proposals.push({
    kind: "guard-insertion",
    requiresOwnerApproval: false,
    summary: guardSummary,
    explain: baseExplain + " " + guardSummary,
  });

  proposals.push({
    kind: "width-widening",
    requiresOwnerApproval: true,
    summary: "Widen operands/flow to Int64 (requires explicit owner approval; Int64 remains refused at i32-only SLIDE stages).",
    explain: baseExplain + " Widening an integer width changes the declared contract/ABI and must be approved by the owner (never auto-applied).",
  });

  void loc;
  return proposals;
}

export function checkI32OverflowRanges(
  ast: AstNode,
  options?: I32RangeCheckOptions,
): I32RangeCheckResult {
  const strictUnknown = options?.strictUnknownAsError === true;
  const diagnostics: I32OverflowDiagnostic[] = [];
  let definiteOverflowCount = 0;
  let unprovenOverflowCount = 0;
  const uncoveredExpressions: I32UncoveredExpression[] = [];
  function recordUncovered(flowName: string, node: AstNode | undefined, kind: string): void {
    const entry: I32UncoveredExpression = node?.location !== undefined
      ? { flowName, kind, location: node.location }
      : { flowName, kind };
    uncoveredExpressions.push(entry);
  }
  type ExprEval = { readonly kind: "interval"; readonly interval: IntInterval } | { readonly kind: "non-int" } | { readonly kind: "uncovered"; readonly reason: string };

  function recordDiag(
    flowName: string,
    op: OverflowOp,
    verdict: "DENY" | "UNKNOWN",
    iv: IntInterval,
    location: SourceLocation | undefined,
  ): void {
    const isDeny = verdict === "DENY";
    if (isDeny) definiteOverflowCount++;
    else unprovenOverflowCount++;

    const code = isDeny ? FUNGI_INT_OVF_DEFINITE : FUNGI_INT_OVF_UNPROVEN;
    const name = isDeny ? "INT32_DEFINITE_OVERFLOW" : "INT32_OVERFLOW_UNPROVEN";
    const severity: "error" | "warning" = isDeny || strictUnknown ? "error" : "warning";
    const rangeStr = "[" + iv.min.toString() + ", " + iv.max.toString() + "]";
    const message = isDeny
      ? "K3 DENY (" + code + "): i32 '" + op + "' in flow '" + flowName + "' definitely overflows signed 32-bit Int (inferred range " + rangeStr + " is outside [-2147483648, 2147483647])."
      : "K3 UNKNOWN (" + code + "): i32 '" + op + "' in flow '" + flowName + "' cannot be proven free of signed 32-bit Int overflow (inferred range " + rangeStr + " exceeds [-2147483648, 2147483647]).";
    const proposals = buildProposals(op, verdict, iv, location);
    const suggestedFix = proposals[0]?.summary;

    const diag: I32OverflowDiagnostic = {
      code,
      name,
      severity,
      verdict,
      flowName,
      operation: op,
      inferredRange: iv,
      message,
      ...(location !== undefined ? { location } : {}),
      ...(suggestedFix !== undefined ? { suggestedFix } : {}),
      why: isDeny
        ? "Galerina signed Int arithmetic is checked (Fork A=TRAP); an expression whose entire range lies outside [-2^31, 2^31-1] will always trap at runtime."
        : "Galerina signed Int arithmetic traps on overflow; without explicit bounds or rescaling, large inputs will trigger a runtime unreachable trap.",
      risk: "Runtime WebAssembly trap (unreachable) halting the invocation.",
      proposals,
    };
    diagnostics.push(diag);
  }

  const NON_INT_BINARY_OPS = new Set(["==", "!=", "<", "<=", ">", ">=", "&&", "||", "and", "or"]);
  function evalExprDetailed(node: AstNode | undefined, env: EnvState, flowName: string): ExprEval {
    if (!node) return { kind: "non-int" };
    if (node.kind === "boolLiteral" || node.kind === "stringLiteral") return { kind: "non-int" };
    if (node.kind === "numberLiteral") {
      const raw = (node.value ?? "").replace(/_/g, "");
      if (raw.includes(".") || raw.includes("e") || raw.includes("E")) return { kind: "non-int" };
      const lit = parseIntLiteral(node);
      return lit !== undefined ? { kind: "interval", interval: { min: lit, max: lit } } : { kind: "uncovered", reason: "numberLiteral" };
    }
    if (node.kind === "identifier" && typeof node.value === "string") {
      if (env.nonIntVars.has(node.value)) return { kind: "non-int" };
      const iv = env.vars.get(node.value);
      return iv !== undefined ? { kind: "interval", interval: iv } : { kind: "uncovered", reason: "untracked-identifier" };
    }
    if (node.kind === "unaryExpr") {
      const op = node.value ?? "";
      const child = node.children?.[0];
      if (op === "-") {
        if (child?.kind === "numberLiteral") {
          const lit = parseIntLiteral(node);
          return lit !== undefined ? { kind: "interval", interval: { min: lit, max: lit } } : { kind: "uncovered", reason: "unary-neg-literal" };
        }
        const ev = evalExprDetailed(child, env, flowName);
        if (ev.kind === "non-int") return { kind: "non-int" };
        const iv = ev.kind === "interval" ? ev.interval : (recordUncovered(flowName, child, ev.reason), FULL_I32);
        const res = negInterval(iv);
        const verdict = classifyInterval(res);
        if (verdict !== "ALLOW") recordDiag(flowName, "neg", verdict, res, node.location);
        return { kind: "interval", interval: clampI32(res) };
      }
      if (op === "!" || op === "flip") { evalExprDetailed(child, env, flowName); return { kind: "non-int" }; }
      evalExprDetailed(child, env, flowName);
      return { kind: "uncovered", reason: "unary:" + op };
    }
    if (node.kind === "binaryExpr") {
      const op = node.value ?? "";
      const a = node.children?.[0];
      const b = node.children?.[1];
      if (op === "+" || op === "-" || op === "*" || op === "/" || op === "%") {
        const lEv = evalExprDetailed(a, env, flowName);
        const rEv = evalExprDetailed(b, env, flowName);
        if (lEv.kind === "non-int" || rEv.kind === "non-int") return { kind: "non-int" };
        const lIv = lEv.kind === "interval" ? lEv.interval : (recordUncovered(flowName, a, lEv.reason), FULL_I32);
        const rIv = rEv.kind === "interval" ? rEv.interval : (recordUncovered(flowName, b, rEv.reason), FULL_I32);
        if (op === "+") {
          const res = addInterval(lIv, rIv);
          const v = classifyInterval(res);
          if (v !== "ALLOW") recordDiag(flowName, "+", v, res, node.location);
          return { kind: "interval", interval: clampI32(res) };
        }
        if (op === "-") {
          const res = subInterval(lIv, rIv);
          const v = classifyInterval(res);
          if (v !== "ALLOW") recordDiag(flowName, "-", v, res, node.location);
          return { kind: "interval", interval: clampI32(res) };
        }
        if (op === "*") {
          const res = mulInterval(lIv, rIv);
          const v = classifyInterval(res);
          if (v !== "ALLOW") recordDiag(flowName, "*", v, res, node.location);
          return { kind: "interval", interval: clampI32(res) };
        }
        if (op === "/") {
          if (lIv.min === I32_MIN_BIG && lIv.max === I32_MIN_BIG && rIv.min === -1n && rIv.max === -1n) {
            recordDiag(flowName, "/", "DENY", { min: 2147483648n, max: 2147483648n }, node.location);
          } else if (lIv.min <= I32_MIN_BIG && rIv.min <= -1n && rIv.max >= -1n) {
            recordDiag(flowName, "/", "UNKNOWN", { min: I32_MIN_BIG, max: 2147483648n }, node.location);
          }
          return { kind: "interval", interval: clampI32(divInterval(lIv, rIv)) };
        }
        if (op === "%") return { kind: "interval", interval: clampI32(modInterval(lIv, rIv)) };
      }
      evalExprDetailed(a, env, flowName);
      evalExprDetailed(b, env, flowName);
      return NON_INT_BINARY_OPS.has(op) ? { kind: "non-int" } : { kind: "uncovered", reason: "binary:" + op };
    }
    if (node.kind === "callExpr" && node.children?.[0]?.kind === "identifier" && node.children[0].value === "Slice") {
      for (const c of node.children.slice(1)) evalExprDetailed(c, env, flowName);
      if (node.value === "readI64") return { kind: "non-int" };
      if (node.value === "inBoundsK3" || node.value === "eqBytesK3") return { kind: "interval", interval: { min: -1n, max: 1n } };
      if (node.value === "readU8") return { kind: "interval", interval: { min: 0n, max: 255n } };
      if (node.value === "readI32") return { kind: "interval", interval: FULL_I32 };
    }
    for (const c of node.children ?? []) evalExprDetailed(c, env, flowName);
    return { kind: "uncovered", reason: node.kind };
  }
  function evalExpr(node: AstNode | undefined, env: EnvState, flowName: string): IntInterval | undefined {
    const ev = evalExprDetailed(node, env, flowName);
    return ev.kind === "interval" ? ev.interval : undefined;
  }
  function walkBlock(block: AstNode, env: EnvState, flowName: string): EnvState {
    let cur = env;
    for (const stmt of block.children ?? []) {
      if (stmt.kind === "letDecl" || stmt.kind === "mutDecl") {
        const { name, typeName } = parseDeclNameAndType(stmt.value);
        const init = stmt.children?.[0];
        const initEv = evalExprDetailed(init, cur, flowName);
        const initIv = initEv.kind === "interval" ? initEv.interval : undefined;
        if (isInt32TypeName(typeName) && initEv.kind === "uncovered") recordUncovered(flowName, init, initEv.reason);
        clearRelationsFor(cur, name);
        if (typeName !== undefined && !isInt32TypeName(typeName)) {
          cur.vars.delete(name);
          cur.nonIntVars.add(name);
        } else if (isInt32TypeName(typeName) || initIv !== undefined) {
          cur.nonIntVars.delete(name);
          cur.vars.set(name, initIv ?? FULL_I32);
          if (init?.kind === "identifier" && typeof init.value === "string" && cur.vars.has(init.value)) {
            addLeRelation(cur, name, init.value);
            addLeRelation(cur, init.value, name);
            for (const hi of cur.leRelations.get(init.value) ?? []) {
              if (hi !== name) addLeRelation(cur, name, hi);
            }
            for (const [lo, hiSet] of cur.leRelations) {
              if (lo !== name && hiSet.has(init.value)) addLeRelation(cur, lo, name);
            }
          }
        }
        continue;
      }
      if (stmt.kind === "assignStmt" && typeof stmt.value === "string") {
        const target = stmt.value;
        const rhs = stmt.children?.[0];
        const rhsEv = evalExprDetailed(rhs, cur, flowName);
        const rhsIv = rhsEv.kind === "interval" ? rhsEv.interval : undefined;
        clearRelationsFor(cur, target);
        if (cur.vars.has(target)) {
          if (rhsEv.kind === "uncovered") recordUncovered(flowName, rhs, rhsEv.reason);
          cur.vars.set(target, rhsIv ?? FULL_I32);
        }
        continue;
      }
      if (stmt.kind === "returnStmt") {
        evalExpr(stmt.children?.[0], cur, flowName);
        continue;
      }
      if (stmt.kind === "ifStmt") {
        const cond = stmt.children?.[0];
        const thenBlk = stmt.children?.[1];
        const elseBlk = stmt.children?.[2];
        evalExpr(cond, cur, flowName);
        const thenEnv = cloneEnv(cur);
        narrowByCondition(thenEnv, cond, false);
        const thenOut = thenBlk ? walkBlock(thenBlk, thenEnv, flowName) : thenEnv;
        const thenReturns = blockAlwaysReturns(thenBlk);
        const elseEnv = cloneEnv(cur);
        narrowByCondition(elseEnv, cond, true);
        const elseOut = elseBlk ? walkBlock(elseBlk, elseEnv, flowName) : elseEnv;
        const elseReturns = blockAlwaysReturns(elseBlk);
        if (thenReturns && !elseReturns) cur = elseOut;
        else if (!thenReturns && elseReturns) cur = thenOut;
        else if (!thenReturns && !elseReturns) cur = joinEnvs(thenOut, elseOut);
        continue;
      }
      if (stmt.kind === "whileStmt") {
        const cond = stmt.children?.[0];
        const bodyBlk = stmt.children?.[1];
        const assigned = new Set<string>();
        if (bodyBlk) collectAssignedVars(bodyBlk, assigned);
        const loopEnv = cloneEnv(cur);
        const divConsts = new Map<string, bigint>();
        for (const v of assigned) {
          if (!loopEnv.vars.has(v)) continue;
          const preIv = loopEnv.vars.get(v)!;
          const shrink: MonotonicShrinkInfo = bodyBlk
            ? isMonotonicNonNegShrink(bodyBlk, v)
            : { ok: false, minFloor: 0n, maxFloor: 0n, unconditionalDivConst: undefined, divCount: 0, hasConditionalDiv: false, hasEarlyExit: false };
          if (shrink.ok && preIv.min >= 0n) {
            const newMin = !shrink.hasEarlyExit && shrink.minFloor > 0n && preIv.min >= shrink.minFloor ? shrink.minFloor : 0n;
            const newMax = preIv.max > shrink.maxFloor ? preIv.max : shrink.maxFloor;
            loopEnv.vars.set(v, { min: newMin, max: newMax });
            if (
              shrink.unconditionalDivConst !== undefined &&
              shrink.divCount === 1 &&
              !shrink.hasConditionalDiv &&
              !shrink.hasEarlyExit &&
              shrink.maxFloor === 0n
            ) {
              divConsts.set(v, shrink.unconditionalDivConst);
            }
          } else {
            loopEnv.vars.set(v, FULL_I32);
            clearRelationsFor(loopEnv, v);
          }
        }
        for (const [a, hiSet] of [...loopEnv.leRelations.entries()]) {
          for (const b of [...hiSet]) {
            const aAssigned = assigned.has(a);
            const bAssigned = assigned.has(b);
            if (aAssigned || bAssigned) {
              const ca = divConsts.get(a);
              const cb = divConsts.get(b);
              if (!(aAssigned && bAssigned && ca !== undefined && ca === cb)) hiSet.delete(b);
            }
          }
        }
        evalExpr(cond, loopEnv, flowName);
        if (bodyBlk) {
          const bodyEnv = cloneEnv(loopEnv);
          narrowByCondition(bodyEnv, cond, false);
          walkBlock(bodyBlk, bodyEnv, flowName);
        }
        const postEnv = cloneEnv(loopEnv);
        narrowByCondition(postEnv, cond, true);
        propagateLeBounds(postEnv);
        cur = postEnv;
        continue;
      }
      if (stmt.kind === "block") {
        cur = walkBlock(stmt, cur, flowName);
        continue;
      }
      evalExpr(stmt, cur, flowName);
    }
    return cur;
  }

  function walkFlows(node: AstNode): void {
    if (node.kind === "flowDecl" || node.kind.endsWith("FlowDecl")) {
      const flowName = node.value ?? "<anonymous>";
      const env: EnvState = { vars: new Map(), nonIntVars: new Set(), leRelations: new Map() };
      for (const child of node.children ?? []) {
        if (child.kind === "paramDecl") {
          const { name, typeName } = parseDeclNameAndType(child.value);
          const typeRef = child.children?.find((c) => c.kind === "typeRef")?.value ?? typeName;
          if (isInt32TypeName(typeRef)) env.vars.set(name, FULL_I32);
          else env.nonIntVars.add(name);
        }
      }
      const body = node.children?.find((c) => c.kind === "block");
      if (body) walkBlock(body, env, flowName);
      return;
    }
    for (const c of node.children ?? []) walkFlows(c);
  }

  walkFlows(ast);
  return {
    diagnostics,
    definiteOverflowCount,
    unprovenOverflowCount,
    analysisCoverage: uncoveredExpressions.length === 0 ? "COMPLETE" : "UNKNOWN",
    uncoveredExpressionCount: uncoveredExpressions.length,
    uncoveredExpressions,
  };
}

export interface OverflowFixProposalOutcome {
  readonly outcome: AutoFixOutcome;
  readonly skippedOwnerApprovalCount: number;
  readonly candidateProposalCount: number;
}

export function proposeOverflowAutoFix(
  source: string,
  diagnostics: readonly I32OverflowDiagnostic[],
  originalErrorCount: number,
  recheck: (candidate: string) => number,
): OverflowFixProposalOutcome {
  const fixEdits: FixEdit[] = [];
  let skippedOwnerApprovalCount = 0;
  let candidateProposalCount = 0;
  for (const d of diagnostics) {
    for (const p of d.proposals) {
      if (p.requiresOwnerApproval) {
        skippedOwnerApprovalCount++;
        continue;
      }
      if (p.fixEdit !== undefined) {
        candidateProposalCount++;
        fixEdits.push(p.fixEdit);
      }
    }
  }
  const outcome = computeAutoFix(source, fixEdits, originalErrorCount, recheck);
  return { outcome, skippedOwnerApprovalCount, candidateProposalCount };
}
