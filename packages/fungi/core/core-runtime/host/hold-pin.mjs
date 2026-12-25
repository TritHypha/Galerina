// hold-pin.mjs — zero-legacy host adapter for core-runtime HOLD rows.

import { b, wasm } from "./_k3.mjs";

export const CORE_RUNTIME_HOLD_PIN_SCHEMA = "galerina.core-runtime.hold-pin.v1";

export const CORE_RUNTIME_HOLD_TOPICS = Object.freeze([
  "veo-general-linker",
  "macos-wx-receipt",
  "physical-erasure",
  "trit-width-8-16",
  "binary-same-semantics",
  "retry-budget-owner",
]);

const HOLD_CODE_NAMES = [
  "REQUESTED_NOT_ADMITTED",
  "RT_VEO_GENERAL_LINKER_FORBIDDEN",
  "RT_MACOS_WX_RECEIPT_FORBIDDEN",
  "RT_PHYSICAL_ERASURE_FORBIDDEN",
  "RT_TRIT_WIDTH_8_16_FORBIDDEN",
  "RT_BINARY_SAME_SEMANTICS_FORBIDDEN",
  "RT_RETRY_BUDGET_OWNER_FORBIDDEN",
  "RT_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT",
  "RT_HOLD_REQUEST_MALFORMED",
];

const AUTHORITY_KEYS = new Set([
  "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
  "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
  "kernel", "linker", "imports", "relocations", "mediaWipe", "tritWidth8", "tritWidth16",
]);

const TOPIC_SET = new Set(CORE_RUNTIME_HOLD_TOPICS);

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

function refusal(code) {
  return Object.freeze({
    kind: "REFUSED",
    code,
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function prepareCoreRuntimeHoldRequest(input) {
  const hasAuth = hasAuthorityField(input, 0);
  const isPlain = isPlainDataObject(input);
  const topicValid = isPlain && typeof input.topic === "string" && TOPIC_SET.has(input.topic);
  const codeIdx = wasm.holdPin.holdRequestCode(b(hasAuth), b(isPlain), b(topicValid));
  const verdict = wasm.holdPin.holdRequestVerdictK3(b(hasAuth), b(isPlain), b(topicValid));
  if (verdict !== 1 || codeIdx !== 0) {
    return refusal(HOLD_CODE_NAMES[codeIdx] ?? "RT_HOLD_REQUEST_MALFORMED");
  }
  return Object.freeze({
    kind: "CORE_RUNTIME_HOLD_REQUEST",
    schema: CORE_RUNTIME_HOLD_PIN_SCHEMA,
    status: "REQUESTED_NOT_ADMITTED",
    topic: input.topic,
    requires: Object.freeze({
      ownerDecision: true,
      veoLinkerOwner: true,
      macosLiveReceipt: true,
      physicalErasureProof: true,
    }),
    authorityReleased: false,
    admissionAuthority: false,
  });
}

function forbiddenAction(actionId) {
  const codeIdx = wasm.holdPin.forbiddenActionCode(actionId);
  const verdict = wasm.holdPin.forbiddenActionVerdictK3(actionId);
  if (verdict === 1) {
    return refusal("RT_HOLD_REQUEST_MALFORMED");
  }
  return refusal(HOLD_CODE_NAMES[codeIdx] ?? "RT_HOLD_REQUEST_MALFORMED");
}

export function runGeneralVeoLinker(_input) {
  return forbiddenAction(1);
}

export function obtainMacosWxLiveReceipt(_input) {
  return forbiddenAction(2);
}

export function claimPhysicalMediaWipe(_input) {
  return forbiddenAction(3);
}

export function registerTritWidths8And16(_input) {
  return forbiddenAction(4);
}

export function selectBinarySameSemantics(_input) {
  return forbiddenAction(5);
}

export function assignAlternativeAttemptBudgetOwner(_input) {
  return forbiddenAction(6);
}
