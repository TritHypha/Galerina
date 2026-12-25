// hold-pin.mjs - Zero-trust HOLD-pin host adapter backed by security_hold_and_provider.wasm.
import { holdProviderWasm, k3if } from "./_k3.mjs";

export const CORE_SECURITY_HOLD_PIN_SCHEMA = "galerina.core-security.hold-pin.v1";

export const CORE_SECURITY_HOLD_TOPICS = Object.freeze([
  "secret-model",
  "secret-flow",
  "secret-layout",
  "taint-flow",
  "hardware-risk",
]);

const AUTHORITY_KEYS = new Set([
  "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
  "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
  "kernel", "salt", "hmac", "taint", "hardwareRisk", "unwrap", "ProtectedSecret",
]);

const TOPIC_SET = new Set(CORE_SECURITY_HOLD_TOPICS);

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

function forbiddenAct(actCode, refusalCode) {
  // Always routed through zero-import WASM K3 verdict (-1 unconditionally refuses).
  const verdict = holdProviderWasm.holdForbiddenActVerdictK3(actCode);
  if (k3if(verdict !== -1)) {
    return refusal("SEC_HOLD_REQUEST_MALFORMED");
  }
  return refusal(refusalCode);
}

export function prepareCoreSecurityHoldRequest(input) {
  const hasAuth = hasAuthorityField(input, 0) ? 1 : 0;
  const isPlain = isPlainDataObject(input) ? 1 : 0;
  const topic = isPlain === 1 ? input.topic : undefined;
  const validTopic = typeof topic === "string" && TOPIC_SET.has(topic) ? 1 : 0;
  const code = holdProviderWasm.holdRefusalCode(hasAuth, isPlain, validTopic);
  if (code === 1) return refusal("SEC_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
  if (code !== 0 || holdProviderWasm.holdRequestAdmissionK3(hasAuth, isPlain, validTopic) !== 1) {
    return refusal("SEC_HOLD_REQUEST_MALFORMED");
  }
  return Object.freeze({
    kind: "CORE_SECURITY_HOLD_REQUEST",
    schema: CORE_SECURITY_HOLD_PIN_SCHEMA,
    status: "REQUESTED_NOT_ADMITTED",
    topic,
    requires: Object.freeze({
      ownerDecision: true,
      secretModelOwner: true,
      compilerSecretDiagnostics: true,
      hardwareRiskOwner: true,
    }),
    authorityReleased: false,
    admissionAuthority: false,
  });
}

export function admitSecretReferenceV02(_input) {
  return forbiddenAct(1, "SEC_SECRET_REFERENCE_V02_FORBIDDEN");
}
export function defineSecretVocabulary(_input) {
  return forbiddenAct(2, "SEC_SECRET_VOCABULARY_FORBIDDEN");
}
export function upgradeSecureStringReference(_input) {
  return forbiddenAct(3, "SEC_SECURE_STRING_UPGRADE_FORBIDDEN");
}
export function admitProtectedSecretClass(_input) {
  return forbiddenAct(4, "SEC_PROTECTED_SECRET_FORBIDDEN");
}
export function admitSecretSafeSink(_input) {
  return forbiddenAct(5, "SEC_SAFE_SINK_FORBIDDEN");
}
export function addSecretReferenceProtectedMarker(_input) {
  return forbiddenAct(6, "SEC_SERIALIZATION_MARKER_FORBIDDEN");
}
export function implementSecretSinkFlow(_input) {
  return forbiddenAct(7, "SEC_SECRET_FLOW_FORBIDDEN");
}
export function emitFungiSecretDiagnostics(_input) {
  return forbiddenAct(8, "SEC_FUNGI_SECRET_EMIT_FORBIDDEN");
}
export function admitSecretTaint(_input) {
  return forbiddenAct(9, "SEC_SECRET_TAINT_FORBIDDEN");
}
export function createSecretLayoutDirs(_input) {
  return forbiddenAct(10, "SEC_SECRET_LAYOUT_FORBIDDEN");
}
export function defineMaliciousTaintFlowDiagnostics(_input) {
  return forbiddenAct(11, "SEC_TAINT_FLOW_DIAGNOSTICS_FORBIDDEN");
}
export function defineHardwareRiskReportInputs(_input) {
  return forbiddenAct(12, "SEC_HARDWARE_RISK_FORBIDDEN");
}
