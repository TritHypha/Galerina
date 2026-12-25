import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, `${name}.wasm`));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`${name}.wasm must have 0 imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

const triWasm = loadWasm("tri_logic");
const decisionWasm = loadWasm("decision_logic");
const boolBoundaryWasm = loadWasm("bool_boundary");
const omniWasm = loadWasm("omni_logic");
const defWasm = loadWasm("logic_definitions");

export const wasmModules = Object.freeze({
  tri: triWasm,
  decision: decisionWasm,
  boolBoundary: boolBoundaryWasm,
  omni: omniWasm,
  definitions: defWasm,
});

// ---------------------------------------------------------------------------
// v0.1 Tri & LogicDefinition API
// ---------------------------------------------------------------------------

export const TRI_FALSE = -1;
export const TRI_UNKNOWN = 0;
export const TRI_TRUE = 1;
export const TRI_LOGIC_STATES = ["Negative", "Neutral", "Positive"];
export const DECISION_LOGIC_STATES = ["Deny", "Review", "Allow"];

const POLICY_CODES = Object.freeze({
  unknown_as_false: 1,
  unknown_as_true: 2,
  unknown_as_error: 3,
});

export function isTri(value) {
  if (typeof value !== "number" || !Number.isInteger(value)) return false;
  return triWasm.isTriK3(value) === 1;
}

function assertTri(value) {
  if (!isTri(value)) {
    throw new TypeError("Invalid Tri value. Expected -1, 0 or 1.");
  }
  return value;
}

export function triNot(value) {
  return triWasm.triNotK3(assertTri(value));
}

export function triAnd(left, right) {
  return triWasm.triAndK3(assertTri(left), assertTri(right));
}

export function triOr(left, right) {
  return triWasm.triOrK3(assertTri(left), assertTri(right));
}

export function triNor(left, right) {
  return triWasm.triNorK3(assertTri(left), assertTri(right));
}

export function triToBool(value, policy) {
  const checked = assertTri(value);
  const verdict = triWasm.triToBoolPolicyK3(checked, POLICY_CODES[policy] ?? 3);
  if (verdict === 1) return true;
  if (verdict === -1) return false;
  throw new Error("Cannot convert Tri unknown to Bool without a non-error policy.");
}

const UTF8_ENCODER = new TextEncoder();

function isSafeGalerinaName(name) {
  if (typeof name !== "string" || name.length === 0) return false;
  const bytes = UTF8_ENCODER.encode(name);
  if (bytes.length === 0 || bytes.length > 4096) return false;
  const mem = new Uint8Array(defWasm.memory.buffer);
  if (bytes.length > mem.length) return false;
  mem.set(bytes, 0);
  const verdict = defWasm.isSafeGalerinaNameK3(0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict === 1;
}

export function validateLogicDefinition(definition) {
  const diagnostics = [];
  if (!isSafeGalerinaName(definition.name)) {
    diagnostics.push({
      code: "FUNGI-LOGIC-001",
      name: "INVALID_NAME",
      severity: "error",
      message: "Logic definition names must be non-empty identifiers beginning with a letter or underscore.",
      path: "name",
    });
  }
  const safeWidth = Number.isSafeInteger(definition.width);
  if (!safeWidth || definition.width < 2) {
    diagnostics.push({
      code: "FUNGI-LOGIC-002",
      name: "INVALID_WIDTH",
      severity: "error",
      message: "Logic width must be a safe integer greater than or equal to 2.",
      path: "width",
    });
  }
  if (definition.states.length !== definition.width) {
    diagnostics.push({
      code: "FUNGI-LOGIC-003",
      name: "STATE_COUNT_MISMATCH",
      severity: "error",
      message: "Logic state count must exactly match the declared width.",
      path: "states",
    });
  } else if (safeWidth && definition.width >= 2 && defWasm.logicWidthVerdictK3(definition.width, definition.states.length) !== 1) {
    diagnostics.push({
      code: "FUNGI-LOGIC-003",
      name: "STATE_COUNT_MISMATCH",
      severity: "error",
      message: "Logic state count must exactly match the declared width.",
      path: "states",
    });
  }

  const seenStates = new Set();
  definition.states.forEach((state, index) => {
    if (!isSafeGalerinaName(state)) {
      diagnostics.push({
        code: "FUNGI-LOGIC-004",
        name: "INVALID_STATE_NAME",
        severity: "error",
        message: "Logic state names must be non-empty identifiers beginning with a letter or underscore.",
        path: `states.${index}`,
      });
    }
    if (seenStates.has(state)) {
      diagnostics.push({
        code: "FUNGI-LOGIC-005",
        name: "DUPLICATE_STATE",
        severity: "error",
        message: `Logic state "${state}" is duplicated.`,
        path: `states.${index}`,
      });
    }
    seenStates.add(state);
  });
  return diagnostics;
}

export function createLogicDefinition(name, width, states) {
  const diagnostics = validateLogicDefinition({ name, width, states });
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors.map((d) => d.message).join(" "));
  }
  return { name, width, states: [...states] };
}

export function createTriLogicDefinition() {
  return createLogicDefinition("Tri", 3, TRI_LOGIC_STATES);
}

export function createDecisionLogicDefinition() {
  return createLogicDefinition("Decision", 3, DECISION_LOGIC_STATES);
}

export function createOmniLogicDefinition(name, states, options = {}) {
  const width = states.length;
  const definition = createLogicDefinition(name, width, states);
  if (defWasm.omniWidthVerdictK3(width, 1, 1) !== 1) {
    throw new RangeError("Omni logic definitions must stay bounded to 256 states or fewer.");
  }
  return {
    ...definition,
    kind: "Omni",
    bounded: true,
    ...(options.description === undefined ? {} : { description: options.description }),
  };
}

export function validateOmniLogicDefinition(definition) {
  const diagnostics = [...validateLogicDefinition(definition)];
  if (definition.kind !== "Omni" || definition.bounded !== true) {
    diagnostics.push({
      code: "FUNGI-LOGIC-006",
      name: "OMNI_MUST_BE_BOUNDED",
      severity: "error",
      message: "Omni logic definitions must be explicitly bounded.",
      path: "bounded",
    });
  }
  if (definition.width > 256) {
    diagnostics.push({
      code: "FUNGI-LOGIC-007",
      name: "OMNI_WIDTH_TOO_LARGE",
      severity: "error",
      message: "Omni logic definitions must declare 256 states or fewer.",
      path: "width",
    });
  }
  return diagnostics;
}

export function isValidLogicState(definition, state) {
  if (!Number.isSafeInteger(state.state) || !Number.isSafeInteger(state.width) || !Number.isSafeInteger(definition.width)) {
    return false;
  }
  return defWasm.isValidLogicStateK3(state.width, definition.width, state.state) === 1;
}

export function createLogicState(definition, state) {
  const diagnostics = validateLogicDefinition(definition);
  if (diagnostics.some((d) => d.severity === "error")) {
    throw new Error("Cannot create a logic state for an invalid definition.");
  }
  if (!isValidLogicState(definition, { width: definition.width, state })) {
    throw new RangeError("Logic state index is outside the declared width.");
  }
  return { width: definition.width, state };
}

export function triToLogicState(value) {
  const definition = createTriLogicDefinition();
  return createLogicState(definition, triWasm.triToLogicStateIndex(assertTri(value)));
}

export function logicStateToTri(state) {
  const definition = createTriLogicDefinition();
  if (!isValidLogicState(definition, state)) {
    throw new RangeError("Logic state is not a valid Tri state.");
  }
  return triWasm.logicStateIndexToTri(state.state);
}

export function createDecisionLogicState(state) {
  const definition = createDecisionLogicDefinition();
  const index = DECISION_LOGIC_STATES.indexOf(state);
  if (index < 0) {
    throw new RangeError("Unknown Decision state.");
  }
  return createLogicState(definition, index);
}

export function validateTruthTable(logic, truthTable) {
  const diagnostics = [...validateLogicDefinition(logic)];
  if (truthTable.length === 0) {
    diagnostics.push({
      code: "FUNGI-LOGIC-008",
      name: "EMPTY_TRUTH_TABLE",
      severity: "warning",
      message: "Truth table has no rows.",
      path: "truthTable",
    });
    return diagnostics;
  }

  const expectedInputCount = truthTable[0]?.inputs.length;
  if (expectedInputCount === undefined || expectedInputCount === 0) {
    diagnostics.push({
      code: "FUNGI-LOGIC-009",
      name: "EMPTY_TRUTH_TABLE_INPUTS",
      severity: "error",
      message: "Truth table rows must declare at least one input.",
      path: "truthTable.0.inputs",
    });
  }

  const rowKeys = new Set();
  truthTable.forEach((row, rowIndex) => {
    if (row.inputs.length !== expectedInputCount) {
      diagnostics.push({
        code: "FUNGI-LOGIC-010",
        name: "TRUTH_TABLE_ARITY_MISMATCH",
        severity: "error",
        message: "Truth table rows must use a consistent input count.",
        path: `truthTable.${rowIndex}.inputs`,
      });
    }
    row.inputs.forEach((input, inputIndex) => {
      if (!isValidLogicState(logic, input)) {
        diagnostics.push({
          code: "FUNGI-LOGIC-011",
          name: "INVALID_INPUT_STATE",
          severity: "error",
          message: "Truth table input state is outside the declared logic width.",
          path: `truthTable.${rowIndex}.inputs.${inputIndex}`,
        });
      }
    });
    if (!isValidLogicState(logic, row.output)) {
      diagnostics.push({
        code: "FUNGI-LOGIC-012",
        name: "INVALID_OUTPUT_STATE",
        severity: "error",
        message: "Truth table output state is outside the declared logic width.",
        path: `truthTable.${rowIndex}.output`,
      });
    }
    const rowKey = row.inputs.map((input) => input.state).join(",");
    if (rowKeys.has(rowKey)) {
      diagnostics.push({
        code: "FUNGI-LOGIC-013",
        name: "DUPLICATE_TRUTH_TABLE_ROW",
        severity: "error",
        message: "Truth table contains a duplicate input combination.",
        path: `truthTable.${rowIndex}.inputs`,
      });
    }
    rowKeys.add(rowKey);
  });

  const expectedRows = expectedInputCount === undefined ? 0 : logic.width ** expectedInputCount;
  if (Number.isSafeInteger(expectedRows) && defWasm.truthTableCompletenessK3(rowKeys.size, expectedRows) === -1) {
    diagnostics.push({
      code: "FUNGI-LOGIC-014",
      name: "INCOMPLETE_TRUTH_TABLE",
      severity: "warning",
      message: "Truth table does not cover every input combination.",
      path: "truthTable",
    });
  }
  return diagnostics;
}

export function createTruthTableReport(logic, truthTable) {
  const diagnostics = validateTruthTable(logic, truthTable);
  return {
    logic,
    truthTable,
    warnings: diagnostics.map((d) => d.message),
  };
}

// ---------------------------------------------------------------------------
// v0.2 TriState API
// ---------------------------------------------------------------------------

export const TRI_STATE_TRUE = Object.freeze({ kind: "true", value: true });
export const TRI_STATE_FALSE = Object.freeze({ kind: "false", value: false });

export function deduplicateUnknownReasons(reasons) {
  const seen = new Set();
  const result = [];
  for (const reason of reasons) {
    if (!seen.has(reason.code)) {
      seen.add(reason.code);
      result.push(reason);
    }
  }
  return result;
}

export function triUnknown(code, message, source) {
  return {
    kind: "unknown",
    reasons: [{ code, message, ...(source === undefined ? {} : { source }) }],
  };
}

export function triUnknownFromReasons(reasons) {
  return { kind: "unknown", reasons: deduplicateUnknownReasons(reasons) };
}

export function combineUnknownReasons(states) {
  const all = [];
  for (const s of states) {
    if (s.kind === "unknown") all.push(...s.reasons);
  }
  return deduplicateUnknownReasons(all);
}

function triStateToCode(s) {
  if (s.kind === "true") return 1;
  if (s.kind === "false") return -1;
  return 0;
}

function codeToTriState(code, sources) {
  if (code === 1) return TRI_STATE_TRUE;
  if (code === -1) return TRI_STATE_FALSE;
  return triUnknownFromReasons(combineUnknownReasons(sources));
}

export function triStateNot(a) {
  if (a.kind === "unknown") return a;
  return codeToTriState(triWasm.triNotK3(triStateToCode(a)), [a]);
}

export function triStateAnd(a, b) {
  return codeToTriState(triWasm.triAndK3(triStateToCode(a), triStateToCode(b)), [a, b]);
}

export function triStateOr(a, b) {
  return codeToTriState(triWasm.triOrK3(triStateToCode(a), triStateToCode(b)), [a, b]);
}

export function triStateNor(a, b) {
  return codeToTriState(triWasm.triNorK3(triStateToCode(a), triStateToCode(b)), [a, b]);
}

export function triStateXnor(a, b) {
  return codeToTriState(triWasm.triXnorK3(triStateToCode(a), triStateToCode(b)), [a, b]);
}

export function triStateImplies(antecedent, consequent) {
  return codeToTriState(triWasm.triImpliesK3(triStateToCode(antecedent), triStateToCode(consequent)), [antecedent, consequent]);
}

// ---------------------------------------------------------------------------
// v0.2 Decision API
// ---------------------------------------------------------------------------

export function allow(reason, evidence = []) {
  return { kind: "allow", reason, evidence };
}

export function deny(reason, evidence = []) {
  return { kind: "deny", reason, evidence };
}

export function review(reason, evidence = []) {
  return { kind: "review", reason, evidence };
}

export function unknownDecision(reason, unknownReasons, evidence = []) {
  return { kind: "unknown", reason, evidence, unknownReasons };
}

function decisionKindToCode(kind) {
  if (kind === "allow") return 1;
  if (kind === "deny") return -1;
  if (kind === "review") return 2;
  if (kind === "unknown") return 0;
  return 99;
}

export function decisionToRuntimeBool(d) {
  return decisionWasm.decisionToRuntimeBoolK3(decisionKindToCode(d.kind)) === 1;
}

export function combineDecisions(decisions) {
  if (decisions.length === 0) return allow("no decisions to combine");

  const allEvidence = [];
  const allUnknownReasons = [];
  let winnerCode = 1;
  let denyReason = "";
  let reviewReason = "";
  let unknownReason = "";

  for (const d of decisions) {
    allEvidence.push(...d.evidence);
    winnerCode = decisionWasm.combineDecisionPairCode(winnerCode, decisionKindToCode(d.kind));
    if (d.kind === "deny") denyReason = d.reason;
    else if (d.kind === "review") reviewReason = d.reason;
    else if (d.kind === "unknown") {
      unknownReason = d.reason;
      allUnknownReasons.push(...d.unknownReasons);
    }
  }

  if (winnerCode === -1) return deny(denyReason, allEvidence);
  if (winnerCode === 2) return review(reviewReason, allEvidence);
  if (winnerCode === 0) return unknownDecision(unknownReason, deduplicateUnknownReasons(allUnknownReasons), allEvidence);
  const firstAllow = decisions.find((d) => d.kind === "allow");
  return allow(firstAllow?.reason ?? "all decisions allow", allEvidence);
}

export function evaluateCapability(request, context) {
  const allEvidence = [...request.evidence, ...context.evidence];
  const code = decisionWasm.evaluateCapabilityDecisionCode(
    context.deniedCapabilities.includes(request.capability) ? 1 : 0,
    context.requiredPolicies.length,
    context.evidence.length,
    context.grantedCapabilities.includes(request.capability) ? 1 : 0,
  );
  if (code === -1) {
    return deny(`Capability "${request.capability}" is explicitly denied for actor "${request.actor}".`, allEvidence);
  }
  if (code === 2) {
    return review(`Capability "${request.capability}" requires policy evaluation but no policy evidence was provided.`, allEvidence);
  }
  if (code === 1) {
    return allow(`Capability "${request.capability}" is granted to actor "${request.actor}".`, allEvidence);
  }
  return unknownDecision(
    `Capability "${request.capability}" has no explicit grant or denial for actor "${request.actor}".`,
    [{
      code: "CAPABILITY_NOT_DECLARED",
      message: `Capability "${request.capability}" is not in the granted or denied list for this context.`,
      source: request.capability,
    }],
    allEvidence,
  );
}

// ---------------------------------------------------------------------------
// v0.2 BoolBoundary API
// ---------------------------------------------------------------------------

function boolDiagnosticFailedClosed(kind, boundaryName) {
  return {
    code: "FUNGI-BOOL-BOUNDARY-001",
    name: "FAILED_CLOSED",
    severity: "error",
    message: `State kind "${kind}" reached boolean boundary "${boundaryName}" and failed closed. Only allow/true passes.`,
    path: boundaryName,
  };
}

function boolDiagnosticUnknownReason(code, message) {
  return {
    code: "FUNGI-BOOL-BOUNDARY-002",
    name: "UNKNOWN_REASON",
    severity: "info",
    message: `[${code}] ${message}`,
  };
}

function isTriStateInput(input) {
  return (
    typeof input === "object" &&
    input !== null &&
    "kind" in input &&
    (input.kind === "true" || input.kind === "false" || input.kind === "unknown") &&
    !("reason" in input)
  );
}

export function validateBoolBoundary(input, context) {
  const isTriIn = isTriStateInput(input);
  const inputKind = isTriIn ? 1 : 2;
  const stateCode = isTriIn ? triStateToCode(input) : decisionKindToCode(input.kind);
  const allowed = boolBoundaryWasm.boolBoundaryAllowedK3(inputKind, stateCode) === 1;
  const value = boolBoundaryWasm.boolBoundaryValueK3(inputKind, stateCode) === 1;

  if (isTriIn) {
    if (allowed) {
      return {
        allowed: true,
        value,
        diagnostics: [],
        reason: value ? "TriState is true." : "TriState is false.",
      };
    }
    const diagnostics = [
      boolDiagnosticFailedClosed("unknown", context.boundaryName),
      ...input.reasons.map((r) => boolDiagnosticUnknownReason(r.code, r.message)),
    ];
    return {
      allowed: false,
      value: false,
      diagnostics,
      reason: `TriState unknown at boundary "${context.boundaryName}". Failing closed.`,
    };
  }

  if (allowed) {
    return { allowed: true, value, diagnostics: [], reason: input.reason };
  }

  const diagnostics = [boolDiagnosticFailedClosed(input.kind, context.boundaryName)];
  if (input.kind === "unknown") {
    diagnostics.push(...input.unknownReasons.map((r) => boolDiagnosticUnknownReason(r.code, r.message)));
  }
  return {
    allowed: false,
    value: false,
    diagnostics,
    reason: `Decision "${input.kind}" at boundary "${context.boundaryName}". Failing closed. ${input.reason}`,
  };
}

// ---------------------------------------------------------------------------
// v0.2 Omni & Trace API
// ---------------------------------------------------------------------------

export const OMNI_MIN_ALLOW_CONFIDENCE = 0.8;
export const OMNI_TRACE_SCHEMA = "galerina.core-logic.omni-trace.v1";
export const MAX_OMNI_TRACE_EVIDENCE = 64;

const OMNI_STATE_CODES = Object.freeze({
  true: 1,
  false: 2,
  unknown: 3,
  partial_true: 4,
  partial_false: 5,
  conflicted: 6,
  deferred: 7,
  inconsistent: 8,
});

const TRACE_RULE_BY_CODE = Object.freeze({
  0: "review-invalid-input",
  1: "deny-false",
  2: "allow-confident-true",
  3: "review-low-confidence-true",
  4: "review-uncertain",
});

function omniStateToCode(state) {
  return typeof state === "string" && Object.prototype.hasOwnProperty.call(OMNI_STATE_CODES, state)
    ? OMNI_STATE_CODES[state]
    : 0;
}

export function isOmniState(value) {
  return omniWasm.isOmniStateValidK3(omniStateToCode(value)) === 1;
}

export function isOmniUncertain(state) {
  return omniWasm.isOmniUncertainK3(omniStateToCode(state)) === 1;
}

function confidenceToBps(confidence) {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) return -1;
  if (confidence < 0 || confidence > 1) return -1;
  return Math.floor(confidence * 10000);
}

export function omniToDecision(omni) {
  const evidence = omni.evidence.map((e) => ({
    code: e.code,
    message: e.message,
    ...(e.source === undefined ? {} : { source: e.source }),
  }));
  const stateCode = omniStateToCode(omni.state);
  const bps = confidenceToBps(omni.confidence);
  const decCode = omniWasm.omniToDecisionCode(stateCode, bps);

  if (decCode === -1) {
    return deny(omni.reasons.join("; ") || "OmniDecision state is false.", evidence);
  }
  if (decCode === 1) {
    return allow(omni.reasons.join("; ") || "OmniDecision state is true with sufficient confidence.", evidence);
  }
  if (omni.state === "true") {
    return review(
      `OmniDecision state is "true" but confidence (${omni.confidence}) is below threshold (${OMNI_MIN_ALLOW_CONFIDENCE}). Escalating to review.`,
      evidence,
    );
  }
  const uncertain = isOmniUncertain(omni.state);
  const stateLabel = uncertain ? `uncertain state "${omni.state}"` : omni.state;
  return review(`OmniDecision has ${stateLabel}. Escalating to review for deterministic resolution.`, evidence);
}

const WITHHELD = "(value withheld)";

function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isUnitInterval(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
}

function isEvidence(v) {
  return (
    isRecord(v) &&
    typeof v.code === "string" &&
    v.code.length > 0 &&
    typeof v.message === "string" &&
    isUnitInterval(v.confidence) &&
    (v.source === undefined || typeof v.source === "string")
  );
}

function omniDiagInvalidState(value, pathStr) {
  return {
    code: "FUNGI-OMNI-005",
    name: "INVALID_STATE",
    severity: "error",
    message: `"${String(value)}" is not a valid OmniState. Expected one of: true, false, unknown, partial_true, partial_false, conflicted, deferred, inconsistent.`,
    ...(pathStr === undefined ? {} : { path: pathStr }),
  };
}

function omniDiagAdvisoryViolated(pathStr) {
  return {
    code: "FUNGI-OMNI-002",
    name: "ADVISORY_ONLY_VIOLATED",
    severity: "error",
    message: "OmniDecision.advisoryOnly must always be true. Omni logic is advisory and must not control deterministic execution directly.",
    ...(pathStr === undefined ? {} : { path: pathStr }),
  };
}

function omniDiagConfidence(confidence, pathStr) {
  return {
    code: "FUNGI-OMNI-003",
    name: "CONFIDENCE_OUT_OF_RANGE",
    severity: "error",
    message: `OmniDecision.confidence must be in the range [0, 1]. Received: ${confidence}.`,
    ...(pathStr === undefined ? {} : { path: pathStr }),
  };
}

function omniDiagMalformedEvidence(pathStr) {
  return {
    code: "FUNGI-OMNI-004",
    name: "MALFORMED_EVIDENCE",
    severity: "error",
    message: "OmniEvidence is missing a required field (code, message, or confidence).",
    ...(pathStr === undefined ? {} : { path: pathStr }),
  };
}

export function validateOmniDecision(input) {
  if (!isRecord(input)) return [omniDiagInvalidState(WITHHELD)];
  const diagnostics = [];
  if (!isOmniState(input.state)) diagnostics.push(omniDiagInvalidState(WITHHELD, "state"));
  if (input.advisoryOnly !== true) diagnostics.push(omniDiagAdvisoryViolated("advisoryOnly"));
  if (!isUnitInterval(input.confidence)) {
    diagnostics.push(omniDiagConfidence(typeof input.confidence === "number" ? input.confidence : Number.NaN, "confidence"));
  }
  if (!Array.isArray(input.reasons) || !input.reasons.every((r) => typeof r === "string")) {
    diagnostics.push(omniDiagMalformedEvidence("reasons"));
  }
  if (!Array.isArray(input.evidence) || omniWasm.omniEvidenceCountVerdictK3(input.evidence.length) !== 1) {
    diagnostics.push(omniDiagMalformedEvidence("evidence"));
  } else {
    input.evidence.forEach((item, index) => {
      if (!isEvidence(item)) diagnostics.push(omniDiagMalformedEvidence(`evidence.${index}`));
    });
  }
  return diagnostics;
}

function pushStep(steps, kind, code, extra = {}) {
  steps.push(Object.freeze({
    index: steps.length,
    kind,
    code,
    ...(extra.confidence === undefined ? {} : { confidence: extra.confidence }),
    ...(extra.source === undefined ? {} : { source: extra.source }),
  }));
}

export function traceOmniDecision(input) {
  const steps = [];
  const diagnostics = Object.freeze(validateOmniDecision(input).map((d) => Object.freeze({ ...d })));
  if (diagnostics.length > 0) {
    for (const d of diagnostics) pushStep(steps, "validate", d.code);
    pushStep(steps, "convert", "review-invalid-input");
    const decision = review("OmniDecision failed validation. Escalating to review.");
    return Object.freeze({
      decision,
      trace: Object.freeze({
        schema: OMNI_TRACE_SCHEMA,
        advisoryOnly: true,
        valid: false,
        threshold: OMNI_MIN_ALLOW_CONFIDENCE,
        evidence: Object.freeze([]),
        diagnostics,
        rule: "review-invalid-input",
        decisionKind: decision.kind,
        steps: Object.freeze(steps),
      }),
    });
  }

  const omni = input;
  pushStep(steps, "validate", "ok");
  const evidence = Object.freeze(omni.evidence.map((item) => {
    pushStep(steps, "evidence", item.code, { confidence: item.confidence, ...(item.source === undefined ? {} : { source: item.source }) });
    return Object.freeze({ code: item.code, confidence: item.confidence, ...(item.source === undefined ? {} : { source: item.source }) });
  }));
  const uncertain = isOmniUncertain(omni.state);
  pushStep(steps, "classify", omni.state);

  const ruleCode = omniWasm.omniTraceRuleCode(omniStateToCode(omni.state), confidenceToBps(omni.confidence));
  const rule = TRACE_RULE_BY_CODE[ruleCode] ?? "review-invalid-input";
  const decision = omniToDecision(omni);
  pushStep(steps, "convert", rule);

  return Object.freeze({
    decision,
    trace: Object.freeze({
      schema: OMNI_TRACE_SCHEMA,
      advisoryOnly: true,
      valid: true,
      state: omni.state,
      confidence: omni.confidence,
      uncertain,
      threshold: OMNI_MIN_ALLOW_CONFIDENCE,
      evidence,
      diagnostics,
      rule,
      decisionKind: decision.kind,
      steps: Object.freeze(steps),
    }),
  });
}

// ---------------------------------------------------------------------------
// HOLD-pin API
// ---------------------------------------------------------------------------

export const CORE_LOGIC_HOLD_PIN_SCHEMA = "galerina.core-logic.hold-pin.v1";
export const CORE_LOGIC_HOLD_TOPICS = Object.freeze([
  "ai-orchestration",
  "omni-runtime-control",
  "omni-compiler-override",
]);

const HOLD_TOPIC_CODES = Object.freeze({
  "ai-orchestration": 1,
  "omni-runtime-control": 2,
  "omni-compiler-override": 3,
});

const AUTHORITY_KEYS = new Set([
  "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
  "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
  "kernel", "orchestration", "prompt", "model", "llm", "agent",
]);

function isPlainDataObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasAuthorityField(value, depth) {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "string" && AUTHORITY_KEYS.has(key)) return true;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) return true;
    if (hasAuthorityField(descriptor.value, depth + 1)) return true;
  }
  return false;
}

function holdRefusal(code) {
  return Object.freeze({
    kind: "REFUSED",
    code,
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function prepareCoreLogicHoldRequest(input) {
  const hasAuth = hasAuthorityField(input, 0) ? 1 : 0;
  const isPlain = isPlainDataObject(input) ? 1 : 0;
  const topicCode = isPlain === 1 && typeof input.topic === "string" ? (HOLD_TOPIC_CODES[input.topic] ?? 0) : 0;
  const verdict = omniWasm.holdPinRequestVerdict(hasAuth, isPlain, topicCode);
  if (verdict === -1) return holdRefusal("LOGIC_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
  if (verdict !== 1) return holdRefusal("LOGIC_HOLD_REQUEST_MALFORMED");
  return Object.freeze({
    kind: "CORE_LOGIC_HOLD_REQUEST",
    schema: CORE_LOGIC_HOLD_PIN_SCHEMA,
    status: "REQUESTED_NOT_ADMITTED",
    topic: input.topic,
    requires: Object.freeze({
      ownerDecision: true,
      ownerV1ShipDecision: true,
      phase3Authorization: true,
    }),
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function integrateAiOrchestration() {
  return holdRefusal("LOGIC_AI_ORCHESTRATION_FORBIDDEN");
}

export function driveRuntimeFromOmni() {
  return holdRefusal("LOGIC_OMNI_RUNTIME_CONTROL_FORBIDDEN");
}

export function overrideCompilerFromOmni() {
  return holdRefusal("LOGIC_OMNI_COMPILER_OVERRIDE_FORBIDDEN");
}
