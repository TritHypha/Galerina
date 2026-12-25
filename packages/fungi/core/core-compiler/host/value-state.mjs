// value-state.mjs - Zero-import .fungi/WASM-backed ValueStateFlags lattice,
// governed SINK_REQUIREMENTS matcher (zero regexes), affine PassportStage typestate,
// and secret-lease / declassifier-shadow K3 verdict host adapter (Stage 2 Slice 4).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, 0 legacy TS imports.
import { valueState, withStagedUtf16 } from "./_k3.mjs";

export const FUNGI_AFFINE_005 = Object.freeze({
  code: "FUNGI-AFFINE-005",
  name: "SECRET_LEASE_RUNTIME_UNWIRED",
  severity: "error",
  message: "A secret lease cannot be used until compiler-enforced cleanup is bound to a runtime.",
  why: "Single-use transfer does not wipe or retire secret storage when the owning scope exits.",
  suggestedFix: "Keep secret-lease use on hold until cleanup semantics, path-sensitive discharge, and the runtime binding are implemented together.",
});

export const FUNGI_GATE_003 = Object.freeze({
  code: "FUNGI-GATE-003",
  name: "GATE_ANNOTATION_REQUIRED",
  severity: "error",
  message: "This flow is annotated @gate. Callers must use error propagation (?) and assign the result to a 'safe mut' binding.",
  why: "@gate flows are the only way to transition data from unsafe to safe. Without the ? operator, errors are silently ignored and the transition is not proven.",
  suggestedFix: "Change the call to: safe mut name = gateFn(value)?",
});

export const PassportStage = Object.freeze({
  Raw: 0,
  Verified: 1,
  Authorized: 2,
  Sealed: 3,
});

export const ValueStateFlags = Object.freeze({
  None: 0,
  Unsafe: 1 << 0,
  Safe: 1 << 1,
  Validated: 1 << 2,
  Tainted: 1 << 3,
  Protected: 1 << 4,
  Redacted: 1 << 5,
  Secret: 1 << 6,
  ReadOnly: 1 << 7,
});

export const SINK_REQUIREMENTS_ENTRIES = Object.freeze([
  Object.freeze(["AuditLog.write", Object.freeze({ requiredState: "redacted", policyNote: "Audit logs must not contain raw PII. Use redact() before logging.", match: "exact" })]),
  Object.freeze(["database.write", Object.freeze({ requiredState: "validated", policyNote: "All database writes require validated data.", match: "exact" })]),
  Object.freeze(["network.outbound", Object.freeze({ requiredState: "validated", policyNote: "Network output must be validated before transmission.", match: "exact" })]),
  Object.freeze(["response.body", Object.freeze({ requiredState: "safe", policyNote: "API response bodies must use safe, validated values.", match: "exact" })]),
  Object.freeze(["log.write", Object.freeze({ requiredState: "redacted", policyNote: "Log writes must not include secrets or raw PII.", match: "exact" })]),
  Object.freeze(["ai.remoteInference", Object.freeze({ requiredState: "validated", policyNote: "AI calls must use validated, governed inputs.", match: "exact" })]),
  Object.freeze(["shell.exec", Object.freeze({ requiredState: "validated", policyNote: "Shell commands must use validated arguments to prevent injection.", match: "exact" })]),
  Object.freeze(["FileSystem.write", Object.freeze({ requiredState: "safe", policyNote: "Filesystem writes require safe values.", match: "exact" })]),
]);

const SINK_CODE_TABLE = Object.freeze({
  1: SINK_REQUIREMENTS_ENTRIES[0][1],
  2: SINK_REQUIREMENTS_ENTRIES[1][1],
  3: SINK_REQUIREMENTS_ENTRIES[2][1],
  4: SINK_REQUIREMENTS_ENTRIES[3][1],
  5: SINK_REQUIREMENTS_ENTRIES[4][1],
  6: SINK_REQUIREMENTS_ENTRIES[5][1],
  7: SINK_REQUIREMENTS_ENTRIES[6][1],
  8: SINK_REQUIREMENTS_ENTRIES[7][1],
  11: Object.freeze({ requiredState: "validated", policyNote: "Database operations require validated data.", match: "pattern" }),
  12: Object.freeze({ requiredState: "validated", policyNote: "HTTP write methods require validated data.", match: "pattern" }),
  13: Object.freeze({ requiredState: "validated", policyNote: "Email sends require validated data.", match: "pattern" }),
  14: Object.freeze({ requiredState: "validated", policyNote: "Payment operations require validated data.", match: "pattern" }),
  15: Object.freeze({ requiredState: "validated", policyNote: "AI model calls require validated, governed inputs.", match: "pattern" }),
  16: Object.freeze({ requiredState: "safe", policyNote: "Filesystem writes require safe values.", match: "pattern" }),
  17: Object.freeze({ requiredState: "safe", policyNote: "Filesystem writes require safe values.", match: "pattern" }),
  18: Object.freeze({ requiredState: "redacted", policyNote: "Audit writes must not contain raw PII. Use redact() before logging.", match: "pattern" }),
});

export const SINK_REQUIREMENTS_TABLE = Object.freeze(
  Object.assign(
    Object.create(null),
    Object.fromEntries(SINK_REQUIREMENTS_ENTRIES),
  ),
);

export function getSinkRequirement(fullCallName) {
  if (typeof fullCallName !== "string" || fullCallName.length === 0 || fullCallName.length > 128) {
    return undefined;
  }
  const code = withStagedUtf16(valueState, fullCallName, (n) => valueState.classifySinkRequirement(0, n));
  if (code === 0) return undefined;
  return SINK_CODE_TABLE[code];
}

export function classifyPassportGateStage(fullCallName) {
  if (typeof fullCallName !== "string" || fullCallName.length === 0 || fullCallName.length > 128) return 0;
  return withStagedUtf16(valueState, fullCallName, (n) => valueState.classifyPassportGateStage(0, n));
}

export function requiredPassportStage(fullCallName) {
  if (typeof fullCallName !== "string" || fullCallName.length === 0 || fullCallName.length > 128) return undefined;
  const stage = withStagedUtf16(valueState, fullCallName, (n) => valueState.requiredPassportStage(0, n));
  return stage > 0 ? stage : undefined;
}

export function passportTransitionK3(currentStage, gateStage, alreadyConsumed = false) {
  return valueState.passportTransitionK3(currentStage | 0, gateStage | 0, alreadyConsumed ? 1 : 0);
}

export function passportSinkCheckK3(currentStage, requiredStage, alreadyConsumed = false) {
  return valueState.passportSinkCheckK3(currentStage | 0, requiredStage | 0, alreadyConsumed ? 1 : 0);
}

export function mergeValueStateFlags(a, b) {
  return valueState.mergeValueStateFlags(a | 0, b | 0);
}

export function isUnsafeUngatedK3(flags) {
  return valueState.isUnsafeUngatedK3(flags | 0);
}

const REQ_STATE_TO_CODE = Object.assign(Object.create(null), {
  safe: 1,
  validated: 2,
  redacted: 3,
  nonPII: 4,
});

export function satisfiesSinkStateK3(flags, requiredState) {
  const code = typeof requiredState === "string" ? (REQ_STATE_TO_CODE[requiredState] ?? 0) : (requiredState | 0);
  return valueState.satisfiesSinkStateK3(flags | 0, code);
}

export function affineSecretLeaseVerdictK3() {
  return valueState.affineSecretLeaseVerdictK3();
}

export function declassifierShadowVerdictK3(isShadowing, isFloorProtected) {
  return valueState.declassifierShadowVerdictK3(isShadowing ? 1 : 0, isFloorProtected ? 1 : 0);
}
