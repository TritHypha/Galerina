// =============================================================================
// TriRegex — ternary streaming pattern matching, ReDoS-immune by construction.
// Public API backed by zero-import .fungi WASM policies.
// Provenance: dp-rd-0459 (defensive publication).
// Contact hello@trithypha.dev · Apache-2.0.
// =============================================================================
import { compileAst } from "./compile.mjs";
import { parsePattern } from "./parser.mjs";
import { TriMatcher } from "./engine.mjs";
import { DEFAULT_BUDGET } from "./types.mjs";
import { b, isSafeI64, toI64, policy, k3if } from "./_k3.mjs";

export const VERSION = "0.1.1";
export { MATCH, INDETERMINATE, SECURITY_VETO, DEFAULT_BUDGET } from "./types.mjs";
export { TriMatcher, NO_CHAR_RANGES } from "./engine.mjs";

export function compile(pattern, opts = {}) {
  if (typeof pattern !== "string") {
    return {
      ok: false,
      verdict: -1,
      code: "TPRX-PARSE",
      reason: "pattern must be a string",
    };
  }
  const supplied = opts.budget ?? {};
  const hostNesting = policy.hostNestingCeiling();
  const maxNesting = supplied.maxNesting ?? hostNesting;
  const budget = {
    maxInstructions: supplied.maxInstructions ?? DEFAULT_BUDGET.maxInstructions,
    maxPatternLength: supplied.maxPatternLength ?? DEFAULT_BUDGET.maxPatternLength,
    maxRepetition: supplied.maxRepetition ?? DEFAULT_BUDGET.maxRepetition,
    maxNesting,
  };
  for (const [name, value, minimum] of [
    ["maxInstructions", budget.maxInstructions, 1],
    ["maxPatternLength", budget.maxPatternLength, 0],
    ["maxRepetition", budget.maxRepetition, 0],
    ["maxNesting", maxNesting, 1],
  ]) {
    if (policy.validateBudgetFieldK3(b(isSafeI64(value)), toI64(value), toI64(minimum)) !== 1) {
      return {
        ok: false,
        verdict: -1,
        code: "TPRX-BUDGET",
        reason: `budget.${name} must be a finite safe integer >= ${minimum}`,
      };
    }
  }
  if (policy.validateMaxNestingCeilingK3(toI64(maxNesting), toI64(hostNesting)) !== 1) {
    return {
      ok: false,
      verdict: -1,
      code: "TPRX-BUDGET",
      reason: `budget.maxNesting exceeds the host ceiling (${hostNesting})`,
    };
  }
  const parsed = parsePattern(pattern, budget);
  if (!parsed.ok) return parsed;
  const compiled = compileAst(parsed.ast, budget, pattern.length);
  if ("ok" in compiled) return compiled;
  return {
    ok: true,
    certificate: compiled.certificate,
    matcher: new TriMatcher(compiled, opts.uniformScan === true),
  };
}

export function compileCapability(pattern, opts = {}) {
  const result = compile(pattern, opts);
  if (!result.ok) return result;
  return {
    ok: true,
    capability: Object.freeze({
      kind: "triregex-pattern",
      engineVersion: VERSION,
      pattern,
      certificate: result.certificate,
      matcher: result.matcher,
    }),
  };
}

const DEFAULT_FIND_ALL_MAX_MATCHES = policy.defaultFindAllMaxMatches();
const DEFAULT_FIND_ALL_MAX_SUBJECT_CODE_POINTS = policy.defaultFindAllMaxSubjectCodePoints();
const DEFAULT_FIND_ALL_MAX_WORK_UNITS = policy.defaultFindAllMaxWorkUnits();

function boundedOption(value, fallback, label) {
  const chosen = value ?? fallback;
  if (policy.validateFindAllOptionK3(b(isSafeI64(chosen)), toI64(chosen)) !== 1) {
    return {
      ok: false,
      verdict: -1,
      code: "TPRX-BUDGET",
      reason: `${label} must be a finite safe integer >= 1`,
    };
  }
  return chosen;
}

export function findAll(capability, subject, options = {}) {
  if (typeof subject !== "string") {
    return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "subject must be a string" };
  }
  const maxMatches = boundedOption(options.maxMatches, DEFAULT_FIND_ALL_MAX_MATCHES, "maxMatches");
  if (typeof maxMatches !== "number") return maxMatches;
  const maxSubject = boundedOption(
    options.maxSubjectCodePoints,
    DEFAULT_FIND_ALL_MAX_SUBJECT_CODE_POINTS,
    "maxSubjectCodePoints",
  );
  if (typeof maxSubject !== "number") return maxSubject;
  const maxWork = boundedOption(
    options.maxCertifiedWorkUnits,
    DEFAULT_FIND_ALL_MAX_WORK_UNITS,
    "maxCertifiedWorkUnits",
  );
  if (typeof maxWork !== "number") return maxWork;

  const codePoints = [...subject];
  if (policy.validateFindAllSubjectK3(toI64(codePoints.length), toI64(maxSubject)) !== 1) {
    return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "subject exceeds maxSubjectCodePoints" };
  }
  const perSearchBound = BigInt(codePoints.length) * BigInt(capability.certificate.perCharWorkBound)
    + BigInt(capability.certificate.boundaryWorkBound);
  const worstCaseSearches = BigInt(maxMatches) + 1n;
  if (k3if(perSearchBound * worstCaseSearches > BigInt(maxWork))) {
    return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "findAll certified work exceeds maxCertifiedWorkUnits" };
  }

  const spans = [];
  let cursor = 0;
  let workUnits = 0;
  while (policy.shouldContinueFindAllLoopK3(toI64(cursor), toI64(codePoints.length)) === 1) {
    if (policy.validateFindAllMatchCountK3(toI64(spans.length), toI64(maxMatches)) !== 1) {
      return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "findAll maxMatches would truncate results" };
    }
    const result = capability.matcher.test(codePoints.slice(cursor).join(""));
    workUnits += result.stats.steps;
    if (policy.validateFindAllRuntimeWorkK3(b(isSafeI64(workUnits)), toI64(workUnits), toI64(maxWork)) !== 1) {
      return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "findAll runtime work exceeded maxCertifiedWorkUnits" };
    }
    if (result.verdict !== 1) break;
    if (result.span === undefined) {
      return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "matcher returned a match without a span" };
    }
    const [start, end] = result.span;
    const remaining = codePoints.length - cursor;
    if (
      policy.validateFindAllSpanK3(
        b(isSafeI64(start)),
        toI64(start),
        b(isSafeI64(end)),
        toI64(end),
        toI64(remaining),
      ) !== 1
    ) {
      return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason: "matcher returned an invalid span" };
    }
    spans.push(Object.freeze([cursor + start, cursor + end]));
    cursor = Number(policy.nextFindAllCursor(toI64(cursor), toI64(end)));
  }
  return { ok: true, spans: Object.freeze(spans), workUnits };
}
