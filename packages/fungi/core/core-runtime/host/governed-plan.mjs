// governed-plan.mjs — zero-legacy host adapter for governed execution plans, fast-path signatures, and AI compute plans.

import { b, callByteValidator, isNonNegativeInt, isPositiveInt, isRecord, wasm } from "./_k3.mjs";
import { validateRuntimeResourceBudget } from "./runtime-contracts.mjs";

const refuse = (code, message, path) => Object.freeze({ code, severity: "error", message, path });
const verdictOf = (diagnostics) => Object.freeze({ allowed: diagnostics.length === 0, diagnostics: Object.freeze([...diagnostics]) });

const isIdent = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isPlanIdentK3", value) === 1;
const isTypeName = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isUpperCamelTypeK3", value) === 1;
const isSha256Hex = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isSha256HexK3", value) === 1;

export const MAX_PLAN_LIST_ITEMS = 256;

function identList(value, path, code, out) {
  if (!Array.isArray(value) || value.length > MAX_PLAN_LIST_ITEMS || !value.every(isIdent) || new Set(value).size !== value.length) {
    out.push(refuse(code, `The ${path} list must hold at most ${MAX_PLAN_LIST_ITEMS} unique identifiers.`, path));
    return [];
  }
  return value;
}

// ── Securely Governed Runtime execution plan ───────────────────────────────
export const GOVERNED_EXECUTION_PLAN_SCHEMA = "galerina.runtime.governed-execution-plan.v1";
export const GOVERNED_EXECUTION_STAGES = Object.freeze(["request", "planning", "verification", "capability-locking", "execution", "audit-proof"]);

const ACTOR_KIND_TO_CODE = { human: 0, service: 1, ai: 2 };
const ZONE_TO_CODE = { "trusted-core": 0, governed: 1, untrusted: 2 };

export function validateGovernedExecutionPlan(plan) {
  if (!isRecord(plan)) return verdictOf([refuse("Galerina_RUNTIME_PLAN_MALFORMED", "Execution plan must be a plain record.", "plan")]);
  const d = [];
  if (plan.schema !== GOVERNED_EXECUTION_PLAN_SCHEMA) d.push(refuse("Galerina_RUNTIME_PLAN_SCHEMA", "Execution plan schema is not supported.", "schema"));
  if (!isIdent(plan.planId)) d.push(refuse("Galerina_RUNTIME_PLAN_ID", "Plan id must be an identifier.", "planId"));
  const actor = plan.actor;
  const actorKnown = isRecord(actor) && Object.prototype.hasOwnProperty.call(ACTOR_KIND_TO_CODE, actor.kind) && isIdent(actor.id);
  const zoneKnown = Object.prototype.hasOwnProperty.call(ZONE_TO_CODE, plan.zone);
  if (!actorKnown) {
    d.push(refuse("Galerina_RUNTIME_PLAN_ACTOR", "Actor must declare a known kind and an identifier.", "actor"));
  } else if (actor.kind === "ai") {
    if (!isIdent(actor.leaseId)) d.push(refuse("Galerina_RUNTIME_PLAN_AI_LEASE_REQUIRED", "An AI actor needs an authority-kernel lease; intent is not authority.", "actor.leaseId"));
    if (plan.zone === "trusted-core") d.push(refuse("Galerina_RUNTIME_PLAN_AI_TRUSTED_CORE", "AI actors never run in the trusted core.", "zone"));
  }
  if (!zoneKnown) d.push(refuse("Galerina_RUNTIME_PLAN_ZONE", "Zone must be trusted-core, governed or untrusted.", "zone"));
  if (plan.zone === "untrusted" && !isIdent(plan.boundary)) d.push(refuse("Galerina_RUNTIME_PLAN_BOUNDARY_REQUIRED", "Untrusted work runs only through a declared boundary.", "boundary"));
  if (actorKnown && zoneKnown) {
    const azK3 = wasm.governedPlan.actorZoneVerdictK3(
      ACTOR_KIND_TO_CODE[actor.kind],
      ZONE_TO_CODE[plan.zone],
      b(isIdent(actor.leaseId)),
      b(isIdent(plan.boundary)),
    );
    if (azK3 !== 1 && d.length === 0) {
      d.push(refuse("Galerina_RUNTIME_PLAN_ZONE", "Actor/zone policy refused by K3.", "zone"));
    }
  }
  identList(plan.effects, "effects", "Galerina_RUNTIME_PLAN_EFFECTS", d);
  identList(plan.capabilities, "capabilities", "Galerina_RUNTIME_PLAN_CAPABILITIES", d);
  if (!isRecord(plan.budget)) d.push(refuse("Galerina_RUNTIME_PLAN_BUDGET_REQUIRED", "Every plan needs an explicit resource budget.", "budget"));
  else for (const diag of validateRuntimeResourceBudget(plan.budget).diagnostics) d.push(refuse(diag.code, diag.message, `budget.${diag.path}`));
  if (plan.auditRequired !== true) d.push(refuse("Galerina_RUNTIME_PLAN_AUDIT_REQUIRED", "Audit is part of execution and cannot be turned off.", "auditRequired"));
  return verdictOf(d);
}

const EVENT_FOR_NEXT_STAGE = Object.freeze({
  request: "plan",
  planning: "verify",
  verification: "lock-capabilities",
  "capability-locking": "execute",
  execution: "audit-proof",
  "audit-proof": undefined,
});

const freezeState = (state) =>
  Object.freeze({ ...state, lockedCapabilities: Object.freeze([...state.lockedCapabilities]), diagnostics: Object.freeze([...state.diagnostics]) });

export function startGovernedExecution(plan) {
  const verdict = validateGovernedExecutionPlan(plan);
  const planId = isRecord(plan) && isIdent(plan.planId) ? plan.planId : "";
  return freezeState({ planId, stage: "request", failed: !verdict.allowed, complete: false, lockedCapabilities: [], diagnostics: verdict.diagnostics });
}

export function advanceGovernedExecution(plan, state, event) {
  const fail = (diag) => freezeState({ ...state, failed: true, complete: false, diagnostics: [...(state.diagnostics ?? []), diag] });
  if (!isRecord(state) || state.failed !== false || state.complete !== false || !GOVERNED_EXECUTION_STAGES.includes(state.stage)) {
    return freezeState({ planId: "", stage: "request", failed: true, complete: false, lockedCapabilities: [], diagnostics: [refuse("Galerina_RUNTIME_PLAN_STATE", "Execution state is failed, complete or malformed.", "state")] });
  }
  const verdict = validateGovernedExecutionPlan(plan);
  if (!verdict.allowed || plan.planId !== state.planId) return fail(refuse("Galerina_RUNTIME_PLAN_CHANGED", "The plan is invalid or is not the plan this execution started with.", "plan"));
  if (!isRecord(event) || event.type !== EVENT_FOR_NEXT_STAGE[state.stage]) return fail(refuse("Galerina_RUNTIME_PLAN_STAGE_ORDER", "Execution stages must run in order: request, planning, verification, capability locking, execution, audit proof.", "event.type"));
  const at = GOVERNED_EXECUTION_STAGES.indexOf(state.stage);
  const nextIdx = at + 1;
  if (wasm.governedPlan.stageTransitionVerdictK3(at, nextIdx) !== 1) {
    return fail(refuse("Galerina_RUNTIME_PLAN_STAGE_ORDER", "Execution stages must run in order: request, planning, verification, capability locking, execution, audit proof.", "event.type"));
  }
  const next = GOVERNED_EXECUTION_STAGES[nextIdx];
  switch (event.type) {
    case "verify":
      if (!isRecord(event.verdict) || event.verdict.allowed !== true || !Array.isArray(event.verdict.diagnostics) || event.verdict.diagnostics.length > 0) {
        return fail(refuse("Galerina_RUNTIME_PLAN_VERIFICATION_FAILED", "Verification did not pass cleanly.", "event.verdict"));
      }
      break;
    case "lock-capabilities": {
      const granted = Array.isArray(event.granted) ? event.granted : [];
      if (!plan.capabilities.every((c) => granted.includes(c))) return fail(refuse("Galerina_RUNTIME_PLAN_CAPABILITY_NOT_GRANTED", "Every requested capability must be explicitly granted before locking.", "event.granted"));
      return freezeState({ ...state, stage: next, lockedCapabilities: [...plan.capabilities] });
    }
    case "audit-proof":
      if (!isIdent(event.proofId)) return fail(refuse("Galerina_RUNTIME_PLAN_AUDIT_PROOF", "Audit proof id must be an identifier.", "event.proofId"));
      return freezeState({ ...state, stage: next, complete: true, auditProofId: event.proofId });
    default:
      break;
  }
  return freezeState({ ...state, stage: next });
}

// ── verified fast path signature and invalidation ──────────────────────────
export const FAST_PATH_SIGNATURE_SCHEMA = "galerina.runtime.fast-path-signature.v1";
export const MAX_FAST_PATH_LEASE_MS = 3_600_000;
export const FAST_PATH_NEVER_BYPASSES = Object.freeze(["policy", "capability-limits", "effect-boundaries", "data-contracts", "audit"]);

const CONTEXT_FIELDS = [
  ["policyHash", "POLICY_CHANGED"],
  ["packageGraphHash", "PACKAGES_CHANGED"],
  ["outputContractHash", "OUTPUT_CONTRACT_CHANGED"],
  ["modelVersion", "MODEL_CHANGED"],
  ["hardwareProfile", "HARDWARE_CHANGED"],
  ["trustState", "TRUST_STATE_CHANGED"],
];

function contextOk(context) {
  if (!isRecord(context)) return false;
  return isSha256Hex(String(context.policyHash)) && isSha256Hex(String(context.packageGraphHash)) && isSha256Hex(String(context.outputContractHash)) &&
    isIdent(context.modelVersion) && isIdent(context.hardwareProfile) && isIdent(context.trustState);
}

export function createFastPathSignature(request) {
  const d = [];
  if (!isRecord(request)) return Object.freeze({ diagnostics: Object.freeze([refuse("Galerina_RUNTIME_FASTPATH_MALFORMED", "Fast path request must be a plain record.", "request")]) });
  for (const key of ["signatureId", "workloadKey", "leaseId"]) if (!isIdent(request[key])) d.push(refuse("Galerina_RUNTIME_FASTPATH_ID", "Fast path ids and workload keys must be identifiers.", key));
  if (!contextOk(request.context)) d.push(refuse("Galerina_RUNTIME_FASTPATH_CONTEXT", "Context needs SHA-256 policy, package graph and output contract hashes plus model, hardware and trust identifiers.", "context"));
  if (!isNonNegativeInt(request.issuedAtMs)) d.push(refuse("Galerina_RUNTIME_FASTPATH_TIME", "issuedAtMs must be a non-negative safe integer.", "issuedAtMs"));
  if (!isPositiveInt(request.leaseMs) || request.leaseMs > MAX_FAST_PATH_LEASE_MS) d.push(refuse("Galerina_RUNTIME_FASTPATH_LEASE", `Fast path leases run 1..${MAX_FAST_PATH_LEASE_MS} ms.`, "leaseMs"));
  if (d.length > 0) return Object.freeze({ diagnostics: Object.freeze(d) });
  const c = request.context;
  const signature = Object.freeze({
    schema: FAST_PATH_SIGNATURE_SCHEMA,
    signatureId: request.signatureId,
    workloadKey: request.workloadKey,
    leaseId: request.leaseId,
    context: Object.freeze({ policyHash: c.policyHash, packageGraphHash: c.packageGraphHash, outputContractHash: c.outputContractHash, modelVersion: c.modelVersion, hardwareProfile: c.hardwareProfile, trustState: c.trustState }),
    issuedAtMs: request.issuedAtMs,
    expiresAtMs: request.issuedAtMs + request.leaseMs,
  });
  return Object.freeze({ signature, diagnostics: Object.freeze([]) });
}

export function checkFastPath(signature, current) {
  const decide = (invalidations) => Object.freeze({ use: invalidations.length === 0, invalidations: Object.freeze(invalidations), stillRequired: FAST_PATH_NEVER_BYPASSES });
  const wellFormed = isRecord(signature) && signature.schema === FAST_PATH_SIGNATURE_SCHEMA &&
    isIdent(signature.signatureId) && isIdent(signature.workloadKey) && isIdent(signature.leaseId) && contextOk(signature.context) &&
    isNonNegativeInt(signature.issuedAtMs) && isNonNegativeInt(signature.expiresAtMs) && signature.expiresAtMs > signature.issuedAtMs;
  if (!wellFormed || !isRecord(current) || !isIdent(current.workloadKey) || !contextOk(current.context) || !isNonNegativeInt(current.nowMs)) return decide(["MALFORMED"]);
  const revokedLeases = Array.isArray(current.revokedLeaseIds) ? current.revokedLeaseIds : [];
  const revokedSignatures = Array.isArray(current.revokedSignatureIds) ? current.revokedSignatureIds : [];
  const revoked = revokedLeases.includes(signature.leaseId) || revokedSignatures.includes(signature.signatureId);
  let contextDiffMask = 0;
  for (let i = 0; i < CONTEXT_FIELDS.length; i += 1) {
    const [field] = CONTEXT_FIELDS[i];
    if (signature.context[field] !== current.context[field]) contextDiffMask |= (1 << i);
  }
  const mask = wasm.lifecycle.fastPathInvalidationMask(
    b(signature.workloadKey === current.workloadKey),
    BigInt(signature.issuedAtMs),
    BigInt(signature.expiresAtMs),
    BigInt(current.nowMs),
    BigInt(MAX_FAST_PATH_LEASE_MS),
    b(revoked),
    contextDiffMask,
  );
  if (mask < 0) return decide(["MALFORMED"]);
  const out = [];
  if (mask & 1) out.push("WORKLOAD_MISMATCH");
  if (mask & 2) out.push("LEASE_TOO_LONG");
  if (mask & 4) out.push("NOT_YET_VALID");
  if (mask & 8) out.push("EXPIRED");
  if (mask & 16) out.push("REVOKED");
  for (let i = 0; i < CONTEXT_FIELDS.length; i += 1) {
    if (mask & (32 << i)) out.push(CONTEXT_FIELDS[i][1]);
  }
  return decide(out);
}

// ── AI compute plan runtime hooks ──────────────────────────────────────────
export const AI_COMPUTE_PLAN_SCHEMA = "galerina.runtime.ai-compute-plan.v1";
const SENSITIVITY_RANK = Object.freeze({ public: 0, internal: 1, confidential: 2, restricted: 3 });
const TARGETS = ["cpu", "gpu", "npu", "wasm"];
const PRECISIONS = ["fp32", "fp16", "bf16", "int8", "int4"];

export const DEFAULT_AI_COMPUTE_POLICY = Object.freeze({
  allowedModelClasses: Object.freeze([]),
  allowedTargets: Object.freeze([]),
  maxSensitivityByTarget: Object.freeze({}),
  allowedTools: Object.freeze([]),
  maxMemoryBytes: 0,
});

export function admitAiComputePlan(plan, policy = DEFAULT_AI_COMPUTE_POLICY) {
  if (!isRecord(plan)) return verdictOf([refuse("Galerina_RUNTIME_AI_PLAN_MALFORMED", "AI compute plan must be a plain record.", "plan")]);
  if (!isRecord(policy)) return verdictOf([refuse("Galerina_RUNTIME_AI_POLICY_MALFORMED", "AI compute policy must be a plain record.", "policy")]);
  const d = [];
  if (plan.schema !== AI_COMPUTE_PLAN_SCHEMA) d.push(refuse("Galerina_RUNTIME_AI_PLAN_SCHEMA", "AI compute plan schema is not supported.", "schema"));
  if (!isIdent(plan.planId)) d.push(refuse("Galerina_RUNTIME_AI_PLAN_ID", "Plan id must be an identifier.", "planId"));
  for (const key of ["inputType", "outputType"]) {
    if (!isTypeName(plan[key])) d.push(refuse("Galerina_RUNTIME_AI_PLAN_TYPE", "Input and output types must be UpperCamel type names.", key));
  }
  const allowedClasses = Array.isArray(policy.allowedModelClasses) ? policy.allowedModelClasses : [];
  if (!isIdent(plan.modelClass) || !allowedClasses.includes(plan.modelClass)) d.push(refuse("Galerina_RUNTIME_AI_PLAN_MODEL_CLASS", "Model class is not allowed by policy.", "modelClass"));
  if (!PRECISIONS.includes(plan.precision)) d.push(refuse("Galerina_RUNTIME_AI_PLAN_PRECISION", "Precision must be fp32, fp16, bf16, int8 or int4.", "precision"));
  if (!isPositiveInt(plan.latencyTargetMs)) d.push(refuse("Galerina_RUNTIME_AI_PLAN_LATENCY", "Latency target must be a positive safe integer.", "latencyTargetMs"));
  const allowedTargets = Array.isArray(policy.allowedTargets) ? policy.allowedTargets : [];
  if (!TARGETS.includes(plan.computeTarget) || !allowedTargets.includes(plan.computeTarget)) {
    d.push(refuse("Galerina_RUNTIME_AI_PLAN_TARGET", "Compute target is not allowed by policy.", "computeTarget"));
  }
  if (!Object.prototype.hasOwnProperty.call(SENSITIVITY_RANK, plan.dataSensitivity)) {
    d.push(refuse("Galerina_RUNTIME_AI_PLAN_SENSITIVITY", "Data sensitivity must be public, internal, confidential or restricted.", "dataSensitivity"));
  } else {
    const caps = isRecord(policy.maxSensitivityByTarget) ? policy.maxSensitivityByTarget : {};
    const cap = Object.prototype.hasOwnProperty.call(caps, plan.computeTarget) ? caps[plan.computeTarget] : undefined;
    const capRank = typeof cap === "string" && Object.prototype.hasOwnProperty.call(SENSITIVITY_RANK, cap) ? SENSITIVITY_RANK[cap] : -1;
    if (wasm.lifecycle.aiSensitivityAllowedK3(SENSITIVITY_RANK[plan.dataSensitivity], capRank) !== 1) {
      d.push(refuse("Galerina_RUNTIME_AI_PLAN_SENSITIVITY_TARGET", "This target may not process data at this sensitivity.", "dataSensitivity"));
    }
  }
  const maxMemory = isNonNegativeInt(policy.maxMemoryBytes) ? policy.maxMemoryBytes : 0;
  if (!isPositiveInt(plan.memoryBytes) || plan.memoryBytes > maxMemory) d.push(refuse("Galerina_RUNTIME_AI_PLAN_MEMORY", "Memory must be positive and within the policy limit.", "memoryBytes"));
  const tools = identList(plan.allowedTools, "allowedTools", "Galerina_RUNTIME_AI_PLAN_TOOLS", d);
  const policyTools = Array.isArray(policy.allowedTools) ? policy.allowedTools : [];
  if (!tools.every((tool) => policyTools.includes(tool))) d.push(refuse("Galerina_RUNTIME_AI_PLAN_TOOL_NOT_ALLOWED", "Every tool in the plan must be allowed by policy.", "allowedTools"));
  if (!isRecord(plan.audit) || plan.audit.required !== true || typeof plan.audit.recordInputs !== "boolean" || typeof plan.audit.recordOutputs !== "boolean") {
    d.push(refuse("Galerina_RUNTIME_AI_PLAN_AUDIT", "AI compute plans require audit with explicit input and output recording choices.", "audit"));
  }
  return verdictOf(d);
}

export function checkAiComputeOutput(plan, output, validateOutput) {
  const outputTypeValid = isRecord(plan) && isTypeName(plan.outputType);
  if (!outputTypeValid) return verdictOf([refuse("Galerina_RUNTIME_AI_PLAN_MALFORMED", "AI compute plan must declare an output type.", "plan")]);
  const validatorPresent = typeof validateOutput === "function";
  if (!validatorPresent) return verdictOf([refuse("Galerina_RUNTIME_AI_OUTPUT_VALIDATOR", "An output validator is required.", "validateOutput")]);
  let ok = false;
  try {
    ok = validateOutput(output) === true;
  } catch {
    ok = false;
  }
  const k3 = wasm.governedPlan.aiComputeOutputVerdictK3(b(outputTypeValid), b(validatorPresent), b(ok));
  return verdictOf(k3 === 1 ? [] : [refuse("Galerina_RUNTIME_AI_OUTPUT_CONTRACT", "AI output does not match the declared output type.", "output")]);
}
