// i32-range.mjs - Zero-import .fungi/WASM-backed checked i32 arithmetic,
// K3 i32 interval/range overflow checker, and re-check-gated repair proposals (Stage 2 Slice 4).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, 0 legacy TS imports.
import { i32Range, setSnapshot, snapshotHas, withStagedUtf16 } from "./_k3.mjs";

export const I32_MIN = i32Range.i32MinValue();
export const I32_MAX = i32Range.i32MaxValue();
export const I32_MIN_BIG = -2147483648n;
export const I32_MAX_BIG = 2147483647n;

export const FUNGI_INT_OVF_DEFINITE = "FUNGI-INT-OVF-001";
export const FUNGI_INT_OVF_UNPROVEN = "FUNGI-INT-OVF-002";

export function isI32Trap(r) {
  return typeof r === "string";
}

export function i32AddChecked(a, b) {
  const ai = a | 0;
  const bi = b | 0;
  if (i32Range.i32AddVerdictK3(ai, bi) !== 1) return "IntegerOverflow";
  return (ai + bi) | 0;
}

export function i32SubChecked(a, b) {
  const ai = a | 0;
  const bi = b | 0;
  if (i32Range.i32SubVerdictK3(ai, bi) !== 1) return "IntegerOverflow";
  return (ai - bi) | 0;
}

export function i32MulChecked(a, b) {
  const ai = a | 0;
  const bi = b | 0;
  if (i32Range.i32MulVerdictK3(ai, bi) !== 1) return "IntegerOverflow";
  return Math.imul(ai, bi) | 0;
}

export function i32DivChecked(a, b) {
  const ai = a | 0;
  const bi = b | 0;
  const trap = i32Range.i32DivTrapKind(ai, bi);
  if (trap === 2) return "DivisionByZero";
  if (trap === 1) return "IntegerOverflow";
  return Math.trunc(ai / bi) | 0;
}

export function i32ModChecked(a, b) {
  const ai = a | 0;
  const bi = b | 0;
  if (i32Range.i32ModTrapKind(ai, bi) === 2) return "DivisionByZero";
  return (ai % bi) | 0;
}

export function i32NegChecked(a) {
  const ai = a | 0;
  if (i32Range.i32NegVerdictK3(ai) !== 1) return "IntegerOverflow";
  return (0 - ai) | 0;
}

export function i32AbsChecked(a) {
  const ai = a | 0;
  if (i32Range.i32AbsVerdictK3(ai) !== 1) return "IntegerOverflow";
  return (ai < 0 ? 0 - ai : ai) | 0;
}

export function i32FromIntegralChecked(n) {
  if (!Number.isFinite(n) || !Number.isInteger(n)) return "IntegerOverflow";
  if (n < I32_MIN || n > I32_MAX) return "IntegerOverflow";
  return n | 0;
}

// ---------- Interval & Range Overflow Checker (WASM K3 backed) ----------

const FULL_I32 = Object.freeze({ min: I32_MIN_BIG, max: I32_MAX_BIG });

const OP_TO_CODE = Object.assign(Object.create(null), {
  "<": 1,
  "<=": 2,
  ">": 3,
  ">=": 4,
  "==": 5,
  "!=": 6,
});
const CODE_TO_OP = Object.freeze(["", "<", "<=", ">", ">=", "==", "!="]);

const NON_INT_BINARY_OPS = setSnapshot(["==", "!=", "<", "<=", ">", ">=", "&&", "||", "and", "or"]);

function clampI32(iv) {
  const min = iv.min < I32_MIN_BIG ? I32_MIN_BIG : iv.min > I32_MAX_BIG ? I32_MAX_BIG : iv.min;
  const max = iv.max < I32_MIN_BIG ? I32_MIN_BIG : iv.max > I32_MAX_BIG ? I32_MAX_BIG : iv.max;
  return min <= max ? { min, max } : FULL_I32;
}

function intersect(a, b) {
  const min = a.min > b.min ? a.min : b.min;
  const max = a.max < b.max ? a.max : b.max;
  return min <= max ? { min, max } : undefined;
}

function joinIntervals(a, b) {
  return { min: a.min < b.min ? a.min : b.min, max: a.max > b.max ? a.max : b.max };
}

function classifyInterval(iv) {
  const v = i32Range.intervalClassifyBoundaryK3(
    iv.min < I32_MIN_BIG ? 1 : 0,
    iv.min > I32_MAX_BIG ? 1 : 0,
    iv.max < I32_MIN_BIG ? 1 : 0,
    iv.max > I32_MAX_BIG ? 1 : 0,
  );
  if (v === 1) return "ALLOW";
  if (v === -1) return "DENY";
  return "UNKNOWN";
}

function addInterval(a, b) {
  return { min: a.min + b.min, max: a.max + b.max };
}

function subInterval(a, b) {
  return { min: a.min - b.max, max: a.max - b.min };
}

function negInterval(a) {
  return { min: -a.max, max: -a.min };
}

function mulInterval(a, b) {
  const p1 = a.min * b.min;
  const p2 = a.min * b.max;
  const p3 = a.max * b.min;
  const p4 = a.max * b.max;
  let min = p1;
  let max = p1;
  if (p2 < min) min = p2;
  if (p2 > max) max = p2;
  if (p3 < min) min = p3;
  if (p3 > max) max = p3;
  if (p4 < min) min = p4;
  if (p4 > max) max = p4;
  return { min, max };
}

function divInterval(a, b) {
  if (b.min <= 0n && b.max >= 0n) return FULL_I32;
  const q1 = a.min / b.min;
  const q2 = a.min / b.max;
  const q3 = a.max / b.min;
  const q4 = a.max / b.max;
  let min = q1;
  let max = q1;
  if (q2 < min) min = q2;
  if (q2 > max) max = q2;
  if (q3 < min) min = q3;
  if (q3 > max) max = q3;
  if (q4 < min) min = q4;
  if (q4 > max) max = q4;
  return { min, max };
}

function modInterval(a, b) {
  if (b.min <= 0n && b.max >= 0n) return FULL_I32;
  const absMin = b.min < 0n ? -b.min : b.min;
  const absMax = b.max < 0n ? -b.max : b.max;
  const absB = absMin > absMax ? absMin : absMax;
  const bound = absB - 1n;
  if (a.min >= 0n) return { min: 0n, max: bound < a.max ? bound : a.max };
  return { min: -bound, max: bound };
}

export function isInt32TypeName(typeName) {
  if (typeof typeName !== "string" || (typeName.length !== 3 && typeName.length !== 5)) return false;
  return withStagedUtf16(i32Range, typeName, (n) => i32Range.isInt32TypeName(0, n) === 1);
}

function parseDeclNameAndType(value) {
  let rest = (value ?? "").trim();
  if (rest.startsWith("unsafe ")) rest = rest.slice("unsafe ".length).trim();
  else if (rest.startsWith("safe ")) rest = rest.slice("safe ".length).trim();
  const idx = rest.indexOf(":");
  if (idx === -1) return { name: rest, typeName: undefined };
  return { name: rest.slice(0, idx).trim(), typeName: rest.slice(idx + 1).trim() };
}

function stripUnderscoresAndCheckDigits(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 95) continue;
    if (ch < 48 || ch > 57) return undefined;
    out += s[i];
  }
  return out.length > 0 ? out : undefined;
}

function parseIntLiteral(node) {
  if (node.kind === "numberLiteral") {
    const digits = stripUnderscoresAndCheckDigits(node.value ?? "");
    if (digits === undefined) return undefined;
    return BigInt(digits);
  }
  if (node.kind === "unaryExpr" && node.value === "-" && node.children?.[0]?.kind === "numberLiteral") {
    const inner = parseIntLiteral(node.children[0]);
    return inner !== undefined ? -inner : undefined;
  }
  return undefined;
}

function newNullMap() {
  return Object.create(null);
}

function cloneEnv(env) {
  const vars = newNullMap();
  for (const k of Object.keys(env.vars)) vars[k] = env.vars[k];
  const nonIntVars = newNullMap();
  for (const k of Object.keys(env.nonIntVars)) nonIntVars[k] = true;
  const leRelations = newNullMap();
  for (const k of Object.keys(env.leRelations)) {
    const src = env.leRelations[k];
    const dst = newNullMap();
    for (const hi of Object.keys(src)) dst[hi] = true;
    leRelations[k] = dst;
  }
  return { vars, nonIntVars, leRelations };
}

function addLeRelation(env, lo, hi) {
  if (lo === hi) return;
  let s = env.leRelations[lo];
  if (!s) {
    s = newNullMap();
    env.leRelations[lo] = s;
  }
  s[hi] = true;
}

function clearRelationsFor(env, name) {
  delete env.leRelations[name];
  for (const k of Object.keys(env.leRelations)) {
    delete env.leRelations[k][name];
  }
}

function propagateLeBounds(env) {
  for (const a of Object.keys(env.leRelations)) {
    const aIv = env.vars[a];
    if (!aIv) continue;
    const hiObj = env.leRelations[a];
    for (const b of Object.keys(hiObj)) {
      const bIv = env.vars[b];
      if (!bIv) continue;
      if (aIv.max > bIv.max) {
        const next = intersect(aIv, { min: I32_MIN_BIG, max: bIv.max });
        if (next) env.vars[a] = next;
      }
      if (bIv.min < aIv.min) {
        const next = intersect(bIv, { min: aIv.min, max: I32_MAX_BIG });
        if (next) env.vars[b] = next;
      }
    }
  }
}

function joinEnvs(a, b) {
  const vars = newNullMap();
  for (const k of Object.keys(a.vars)) {
    const ivB = b.vars[k];
    if (ivB) vars[k] = joinIntervals(a.vars[k], ivB);
  }
  const nonIntVars = newNullMap();
  for (const k of Object.keys(a.nonIntVars)) {
    if (b.nonIntVars[k]) nonIntVars[k] = true;
  }
  const leRelations = newNullMap();
  for (const k of Object.keys(a.leRelations)) {
    const sB = b.leRelations[k];
    if (!sB) continue;
    const both = newNullMap();
    let count = 0;
    for (const v of Object.keys(a.leRelations[k])) {
      if (sB[v]) {
        both[v] = true;
        count++;
      }
    }
    if (count > 0) leRelations[k] = both;
  }
  return { vars, nonIntVars, leRelations };
}

function blockAlwaysReturns(block) {
  if (!block || block.kind !== "block") return false;
  for (const s of block.children ?? []) {
    if (s.kind === "returnStmt") return true;
    if (s.kind === "ifStmt" && s.children && s.children.length >= 3) {
      if (blockAlwaysReturns(s.children[1]) && blockAlwaysReturns(s.children[2])) return true;
    }
  }
  return false;
}

function narrowByCondition(env, cond, negate) {
  if (!cond || cond.kind !== "binaryExpr") return;
  let code = OP_TO_CODE[cond.value ?? ""] ?? 0;
  if (code === 0) return;
  if (negate) code = i32Range.flipComparisonOp(code);
  const op = CODE_TO_OP[code] ?? "";
  if (!op) return;
  const lhs = cond.children?.[0];
  const rhs = cond.children?.[1];
  if (!lhs || !rhs) return;

  if (lhs.kind === "identifier" && typeof lhs.value === "string") {
    const vName = lhs.value;
    const lit = parseIntLiteral(rhs);
    if (lit !== undefined && env.vars[vName] !== undefined) {
      const cur = env.vars[vName];
      let bound = undefined;
      if (op === "<") bound = { min: I32_MIN_BIG, max: lit - 1n };
      else if (op === "<=") bound = { min: I32_MIN_BIG, max: lit };
      else if (op === ">") bound = { min: lit + 1n, max: I32_MAX_BIG };
      else if (op === ">=") bound = { min: lit, max: I32_MAX_BIG };
      else if (op === "==") bound = { min: lit, max: lit };
      if (bound) {
        const next = intersect(cur, bound);
        if (next) env.vars[vName] = next;
      }
      propagateLeBounds(env);
      return;
    }
    if (rhs.kind === "identifier" && typeof rhs.value === "string") {
      const rName = rhs.value;
      const lIv = env.vars[vName];
      const rIv = env.vars[rName];
      if (lIv && rIv) {
        if (op === "<=" || op === "<") {
          addLeRelation(env, vName, rName);
          const cap = op === "<" ? rIv.max - 1n : rIv.max;
          const nextL = intersect(lIv, { min: I32_MIN_BIG, max: cap });
          if (nextL) env.vars[vName] = nextL;
          const floor = op === "<" ? lIv.min + 1n : lIv.min;
          const nextR = intersect(rIv, { min: floor, max: I32_MAX_BIG });
          if (nextR) env.vars[rName] = nextR;
        } else if (op === ">=" || op === ">") {
          addLeRelation(env, rName, vName);
          const floor = op === ">" ? rIv.min + 1n : rIv.min;
          const nextL = intersect(lIv, { min: floor, max: I32_MAX_BIG });
          if (nextL) env.vars[vName] = nextL;
          const cap = op === ">" ? lIv.max - 1n : lIv.max;
          const nextR = intersect(rIv, { min: I32_MIN_BIG, max: cap });
          if (nextR) env.vars[rName] = nextR;
        } else if (op === "==") {
          addLeRelation(env, vName, rName);
          addLeRelation(env, rName, vName);
          const both = intersect(lIv, rIv);
          if (both) {
            env.vars[vName] = both;
            env.vars[rName] = both;
          }
        }
        propagateLeBounds(env);
      }
      return;
    }
  } else if (rhs.kind === "identifier" && typeof rhs.value === "string") {
    const lit = parseIntLiteral(lhs);
    if (lit !== undefined && env.vars[rhs.value] !== undefined) {
      const swappedCode = i32Range.swapComparisonOp(code);
      const swappedOp = CODE_TO_OP[swappedCode] ?? "";
      if (swappedOp) {
        narrowByCondition(env, { kind: "binaryExpr", value: swappedOp, children: [rhs, lhs] }, false);
      }
    }
  }
}

function collectAssignedVars(node, out) {
  if (node.kind === "assignStmt" && typeof node.value === "string") out[node.value] = true;
  for (const c of node.children ?? []) collectAssignedVars(c, out);
}

function isMonotonicNonNegShrink(block, varName) {
  let ok = true;
  let minFloor = 0n;
  let maxFloor = 0n;
  let unconditionalDivConst = undefined;
  let divCount = 0;
  let hasConditionalDiv = false;
  let hasEarlyExit = false;

  function walk(n, inConditional) {
    if (!ok) return;
    const k = n.kind;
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

function buildProposals(op, verdict, iv) {
  const proposals = [];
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
    requiresOwnerApproval: i32Range.repairProposalRequiresOwnerApproval(1) === 1,
    summary: guardSummary,
    explain: baseExplain + " " + guardSummary,
  });

  proposals.push({
    kind: "width-widening",
    requiresOwnerApproval: i32Range.repairProposalRequiresOwnerApproval(2) === 1,
    summary: "Widen operands/flow to Int64 (requires explicit owner approval; Int64 remains refused at i32-only SLIDE stages).",
    explain: baseExplain + " Widening an integer width changes the declared contract/ABI and must be approved by the owner (never auto-applied).",
  });

  return proposals;
}

export function checkI32OverflowRanges(ast, options) {
  const strictUnknown = options?.strictUnknownAsError === true;
  const diagnostics = [];
  let definiteOverflowCount = 0;
  let unprovenOverflowCount = 0;
  const uncoveredExpressions = [];

  function recordUncovered(flowName, node, kind) {
    const entry = node?.location !== undefined
      ? { flowName, kind, location: node.location }
      : { flowName, kind };
    uncoveredExpressions.push(entry);
  }

  function recordDiag(flowName, op, verdict, iv, location) {
    const isDeny = verdict === "DENY";
    if (isDeny) definiteOverflowCount++;
    else unprovenOverflowCount++;

    const code = isDeny ? FUNGI_INT_OVF_DEFINITE : FUNGI_INT_OVF_UNPROVEN;
    const name = isDeny ? "INT32_DEFINITE_OVERFLOW" : "INT32_OVERFLOW_UNPROVEN";
    const sevCode = i32Range.overflowSeverityCode(isDeny ? -1 : 0, strictUnknown ? 1 : 0);
    const severity = sevCode === 1 ? "error" : "warning";
    const rangeStr = "[" + iv.min.toString() + ", " + iv.max.toString() + "]";
    const message = isDeny
      ? "K3 DENY (" + code + "): i32 '" + op + "' in flow '" + flowName + "' definitely overflows signed 32-bit Int (inferred range " + rangeStr + " is outside [-2147483648, 2147483647])."
      : "K3 UNKNOWN (" + code + "): i32 '" + op + "' in flow '" + flowName + "' cannot be proven free of signed 32-bit Int overflow (inferred range " + rangeStr + " exceeds [-2147483648, 2147483647]).";
    const proposals = buildProposals(op, verdict, iv);
    const suggestedFix = proposals[0]?.summary;

    const diag = {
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

  function evalExprDetailed(node, env, flowName) {
    if (!node) return { kind: "non-int" };
    if (node.kind === "boolLiteral" || node.kind === "stringLiteral") return { kind: "non-int" };
    if (node.kind === "numberLiteral") {
      const raw = (node.value ?? "");
      if (raw.includes(".") || raw.includes("e") || raw.includes("E")) return { kind: "non-int" };
      const lit = parseIntLiteral(node);
      return lit !== undefined ? { kind: "interval", interval: { min: lit, max: lit } } : { kind: "uncovered", reason: "numberLiteral" };
    }
    if (node.kind === "identifier" && typeof node.value === "string") {
      if (env.nonIntVars[node.value]) return { kind: "non-int" };
      const iv = env.vars[node.value];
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
          const divV = i32Range.intervalDivOverflowK3(
            lIv.min === I32_MIN_BIG ? 1 : 0,
            lIv.max === I32_MIN_BIG ? 1 : 0,
            lIv.min <= I32_MIN_BIG ? 1 : 0,
            rIv.min === -1n ? 1 : 0,
            rIv.max === -1n ? 1 : 0,
            rIv.min <= -1n && rIv.max >= -1n ? 1 : 0,
          );
          if (divV === -1) {
            recordDiag(flowName, "/", "DENY", { min: 2147483648n, max: 2147483648n }, node.location);
          } else if (divV === 0) {
            recordDiag(flowName, "/", "UNKNOWN", { min: I32_MIN_BIG, max: 2147483648n }, node.location);
          }
          return { kind: "interval", interval: clampI32(divInterval(lIv, rIv)) };
        }
        if (op === "%") return { kind: "interval", interval: clampI32(modInterval(lIv, rIv)) };
      }
      evalExprDetailed(a, env, flowName);
      evalExprDetailed(b, env, flowName);
      return snapshotHas(NON_INT_BINARY_OPS, op) ? { kind: "non-int" } : { kind: "uncovered", reason: "binary:" + op };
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

  function evalExpr(node, env, flowName) {
    const ev = evalExprDetailed(node, env, flowName);
    return ev.kind === "interval" ? ev.interval : undefined;
  }

  function walkBlock(block, env, flowName) {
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
          delete cur.vars[name];
          cur.nonIntVars[name] = true;
        } else if (isInt32TypeName(typeName) || initIv !== undefined) {
          delete cur.nonIntVars[name];
          cur.vars[name] = initIv ?? FULL_I32;
          if (init?.kind === "identifier" && typeof init.value === "string" && cur.vars[init.value] !== undefined) {
            addLeRelation(cur, name, init.value);
            addLeRelation(cur, init.value, name);
            const initHi = cur.leRelations[init.value];
            if (initHi) {
              for (const hi of Object.keys(initHi)) {
                if (hi !== name) addLeRelation(cur, name, hi);
              }
            }
            for (const lo of Object.keys(cur.leRelations)) {
              if (lo !== name && cur.leRelations[lo][init.value]) addLeRelation(cur, lo, name);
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
        if (cur.vars[target] !== undefined) {
          if (rhsEv.kind === "uncovered") recordUncovered(flowName, rhs, rhsEv.reason);
          cur.vars[target] = rhsIv ?? FULL_I32;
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
        const assigned = newNullMap();
        if (bodyBlk) collectAssignedVars(bodyBlk, assigned);
        const loopEnv = cloneEnv(cur);
        const divConsts = newNullMap();
        for (const v of Object.keys(assigned)) {
          if (loopEnv.vars[v] === undefined) continue;
          const preIv = loopEnv.vars[v];
          const shrink = bodyBlk
            ? isMonotonicNonNegShrink(bodyBlk, v)
            : { ok: false, minFloor: 0n, maxFloor: 0n, unconditionalDivConst: undefined, divCount: 0, hasConditionalDiv: false, hasEarlyExit: false };
          if (shrink.ok && preIv.min >= 0n) {
            const newMin = !shrink.hasEarlyExit && shrink.minFloor > 0n && preIv.min >= shrink.minFloor ? shrink.minFloor : 0n;
            const newMax = preIv.max > shrink.maxFloor ? preIv.max : shrink.maxFloor;
            loopEnv.vars[v] = { min: newMin, max: newMax };
            if (
              shrink.unconditionalDivConst !== undefined &&
              shrink.divCount === 1 &&
              !shrink.hasConditionalDiv &&
              !shrink.hasEarlyExit &&
              shrink.maxFloor === 0n
            ) {
              divConsts[v] = shrink.unconditionalDivConst;
            }
          } else {
            loopEnv.vars[v] = FULL_I32;
            clearRelationsFor(loopEnv, v);
          }
        }
        for (const a of Object.keys(loopEnv.leRelations)) {
          const hiObj = loopEnv.leRelations[a];
          for (const b of Object.keys(hiObj)) {
            const aAssigned = Boolean(assigned[a]);
            const bAssigned = Boolean(assigned[b]);
            if (aAssigned || bAssigned) {
              const ca = divConsts[a];
              const cb = divConsts[b];
              if (!(aAssigned && bAssigned && ca !== undefined && ca === cb)) delete hiObj[b];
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

  function walkFlows(node) {
    if (node.kind === "flowDecl" || node.kind.endsWith("FlowDecl")) {
      const flowName = node.value ?? "<anonymous>";
      const env = { vars: newNullMap(), nonIntVars: newNullMap(), leRelations: newNullMap() };
      for (const child of node.children ?? []) {
        if (child.kind === "paramDecl") {
          const { name, typeName } = parseDeclNameAndType(child.value);
          const typeRef = child.children?.find((c) => c.kind === "typeRef")?.value ?? typeName;
          if (isInt32TypeName(typeRef)) env.vars[name] = FULL_I32;
          else env.nonIntVars[name] = true;
        }
      }
      const body = node.children?.find((c) => c.kind === "block");
      if (body) walkBlock(body, env, flowName);
      return;
    }
    for (const c of node.children ?? []) walkFlows(c);
  }

  walkFlows(ast);
  const covV = i32Range.analysisCoverageK3(uncoveredExpressions.length);
  return {
    diagnostics,
    definiteOverflowCount,
    unprovenOverflowCount,
    analysisCoverage: covV === 1 ? "COMPLETE" : "UNKNOWN",
    uncoveredExpressionCount: uncoveredExpressions.length,
    uncoveredExpressions,
  };
}

// ---------- Safe Single-Line FixEdit Applier (zero regexes, WASM K3 span/overlap/accept) ----------

function splitLinesPreservingSep(source) {
  const lineText = [];
  const sep = [];
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const cu = source.charCodeAt(i);
    if (cu === 13 && i + 1 < source.length && source.charCodeAt(i + 1) === 10) {
      lineText.push(source.slice(start, i));
      sep.push("\r\n");
      i++;
      start = i + 1;
    } else if (cu === 10) {
      lineText.push(source.slice(start, i));
      sep.push("\n");
      start = i + 1;
    }
  }
  lineText.push(source.slice(start));
  return { lineText, sep };
}

export function applyFixEdits(source, edits) {
  if (!edits || edits.length === 0) return { result: source, applied: 0, skipped: 0 };
  const { lineText, sep } = splitLinesPreservingSep(source);
  const valid = [];
  let skipped = 0;
  const sorted = [...edits].sort((a, b) => (b.line - a.line) || (b.column - a.column));
  for (const e of sorted) {
    const okInts = Number.isInteger(e.line) && Number.isInteger(e.column) && Number.isInteger(e.endColumn);
    const li = e.line - 1;
    const lineLen = li >= 0 && li < lineText.length ? lineText[li].length : -1;
    const spanV = okInts
      ? i32Range.fixEditSpanValidK3(e.line, e.column, e.endColumn, lineText.length, lineLen)
      : -1;
    if (spanV !== 1) { skipped++; continue; }
    let overlapsAny = false;
    for (let j = 0; j < valid.length; j++) {
      const v = valid[j];
      if (i32Range.fixEditsOverlapK3(v.line, v.column, v.endColumn, e.line, e.column, e.endColumn) !== 1) {
        overlapsAny = true;
        break;
      }
    }
    if (overlapsAny) { skipped++; continue; }
    valid.push(e);
  }
  let applied = 0;
  for (const e of valid) {
    const li = e.line - 1;
    const text = lineText[li];
    lineText[li] = text.slice(0, e.column - 1) + e.replacement + text.slice(e.endColumn - 1);
    applied++;
  }
  let out = "";
  for (let i = 0; i < lineText.length; i++) {
    out += lineText[i];
    if (i < sep.length) out += sep[i];
  }
  return { result: out, applied, skipped };
}

export function proposeOverflowAutoFix(source, diagnostics, originalErrorCount, recheck) {
  const fixEdits = [];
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
  if (fixEdits.length === 0) {
    return { outcome: { fixedSource: source, applied: 0, skipped: 0, accepted: false }, skippedOwnerApprovalCount, candidateProposalCount };
  }
  const { result, applied, skipped } = applyFixEdits(source, fixEdits);
  if (applied === 0) {
    return { outcome: { fixedSource: source, applied: 0, skipped, accepted: false }, skippedOwnerApprovalCount, candidateProposalCount };
  }
  let accepted = false;
  try {
    const rechecked = recheck(result);
    if (typeof rechecked === "number" && Number.isFinite(rechecked) && Number.isInteger(rechecked) && rechecked >= 0) {
      accepted = i32Range.autoFixAcceptCountK3(applied, originalErrorCount | 0, rechecked | 0) === 1;
    }
  } catch {
    accepted = false;
  }
  return {
    outcome: { fixedSource: accepted ? result : source, applied, skipped, accepted },
    skippedOwnerApprovalCount,
    candidateProposalCount,
  };
}
