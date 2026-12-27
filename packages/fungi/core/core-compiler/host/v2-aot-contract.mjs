// v2-aot-contract.mjs - Slice V2-5 zero-dependency host adapter for:
//   - GIR v2 -> Cranelift CLIF Lowering & Allowlisted Target-Profile Gate
//   - Verus-Verified Rust Trampoline & Minimal Memory-Owner Admission Gate
//   - Source-to-Machine Equivalence & SLSA Provenance Attestation Gate (RD-0782 / RD-1300)
//
// Zero legacy TS imports, zero JS regexes, zero dynamic collections (Set/Map),
// and guaranteed linear-memory zero-scrubbing in finally via withStagedPairBytes.
import { createHash } from "node:crypto";
import { v2AotPolicy, withStagedPairBytes } from "./_k3.mjs";
import { validatePostOptGirV2Rewrite, verifyBackendGirV2Unit } from "./gir-v2.mjs";

export const CLIF_LOWERING_PLAN_SCHEMA = "galerina.k3.clif-lowering-plan.v1";
export const SLSA_AOT_PROVENANCE_SCHEMA = "galerina.k3.aot-provenance.v1";

export const AOT_TARGET_PROFILES = Object.freeze({
  "x86_64-pc-windows-msvc": Object.freeze({ targetId: 1, callConv: "windows_fastcall", callConvId: 1 }),
  "x86_64-unknown-linux-gnu": Object.freeze({ targetId: 2, callConv: "system_v", callConvId: 2 }),
  "aarch64-unknown-linux-gnu": Object.freeze({ targetId: 3, callConv: "system_v", callConvId: 2 }),
});

export const CRANELIFT_CALL_CONVS = Object.freeze({
  windows_fastcall: 1,
  system_v: 2,
  fast: 3,
  cold: 4,
});

export const CRANELIFT_OPT_LEVELS = Object.freeze({
  none: 1,
  speed: 2,
  speed_and_size: 3,
});

export const DEFAULT_TRAMPOLINE_BOUNDS = Object.freeze({
  maxStackLimitBytes: 1048576,
  maxHeapLimitBytes: 67108864,
});

function toFlag(v, fallback) {
  if (v === undefined) return fallback;
  if (v === true) return 1;
  if (v === false) return 0;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  return -2;
}

function toIntOrSentinel(v, sentinel) {
  if (typeof v === "number" && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647) {
    return v;
  }
  return sentinel;
}

function stripSha256Prefix(value) {
  if (typeof value !== "string") return "";
  if (value.startsWith("sha256:")) return value.slice(7);
  return value;
}

export function isValidSha256Hex(value) {
  if (typeof value !== "string") return false;
  const hex = stripSha256Prefix(value);
  if (hex.length !== 64) return false;
  for (let i = 0; i < 64; i++) {
    const c = hex.charCodeAt(i);
    const isDigit = c >= 48 && c <= 57;
    const isLower = c >= 97 && c <= 102;
    const isUpper = c >= 65 && c <= 70;
    if (!isDigit && !isLower && !isUpper) return false;
  }
  return true;
}

function asciiLowerBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    out[i] = c >= 65 && c <= 90 ? c + 32 : c;
  }
  return out;
}

export function compareDigestPinK3(actualDigest, expectedDigest) {
  if (typeof actualDigest !== "string" || actualDigest.length === 0) return 0;
  if (typeof expectedDigest !== "string" || expectedDigest.length === 0) return 0;
  if (!isValidSha256Hex(actualDigest) || !isValidSha256Hex(expectedDigest)) return -1;
  const aBytes = asciiLowerBytes(stripSha256Prefix(actualDigest));
  const bBytes = asciiLowerBytes(stripSha256Prefix(expectedDigest));
  return withStagedPairBytes(v2AotPolicy, aBytes, bBytes, (lenA, lenB) =>
    v2AotPolicy.aotDigestEqualsBytesK3(lenA, lenB),
  );
}

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      parts.push(canonicalJson(value[i]));
    }
    return "[" + parts.join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  const pairs = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = value[k];
    if (v === undefined) continue;
    pairs.push(JSON.stringify(k) + ":" + canonicalJson(v));
  }
  return "{" + pairs.join(",") + "}";
}

function sha256Prefixed(text) {
  return "sha256:" + createHash("sha256").update(text, "utf8").digest("hex");
}

function resolveTargetId(targetTriple) {
  if (typeof targetTriple === "number" && Number.isInteger(targetTriple)) return targetTriple;
  if (typeof targetTriple !== "string" || targetTriple.length === 0) return 0;
  if (Object.prototype.hasOwnProperty.call(AOT_TARGET_PROFILES, targetTriple)) {
    return AOT_TARGET_PROFILES[targetTriple].targetId;
  }
  return -1;
}

function resolveCallConvId(callConv) {
  if (typeof callConv === "number" && Number.isInteger(callConv)) return callConv;
  if (typeof callConv !== "string" || callConv.length === 0) return 0;
  if (Object.prototype.hasOwnProperty.call(CRANELIFT_CALL_CONVS, callConv)) {
    return CRANELIFT_CALL_CONVS[callConv];
  }
  return -1;
}

function resolveOptLevelId(optLevel) {
  if (typeof optLevel === "number" && Number.isInteger(optLevel)) return optLevel;
  if (typeof optLevel !== "string" || optLevel.length === 0) return 0;
  if (Object.prototype.hasOwnProperty.call(CRANELIFT_OPT_LEVELS, optLevel)) {
    return CRANELIFT_OPT_LEVELS[optLevel];
  }
  return -1;
}

// --- 1. GIR v2 -> Cranelift CLIF Lowering & Target-Profile Gate ---

export function validateTargetProfileK3({ targetTriple, callConv } = {}) {
  return v2AotPolicy.validateTargetProfileK3(
    resolveTargetId(targetTriple),
    resolveCallConvId(callConv),
  );
}

export function craneliftCodegenSafetyGateK3({
  enableProbestack = true,
  deterministicCodegen = true,
  nanCanonicalization = true,
  guardPagesEnabled = true,
  explicitBoundsChecks = true,
  optLevel = "speed",
} = {}) {
  return v2AotPolicy.craneliftCodegenSafetyGateK3(
    toFlag(enableProbestack, -2),
    toFlag(deterministicCodegen, -2),
    toFlag(nanCanonicalization, -2),
    toFlag(guardPagesEnabled, -2),
    toFlag(explicitBoundsChecks, -2),
    resolveOptLevelId(optLevel),
  );
}

export function buildClifLoweringPlan({
  targetTriple,
  callConv,
  optLevel = "speed",
  enableProbestack = true,
  deterministicCodegen = true,
  nanCanonicalization = true,
  guardPagesEnabled = true,
  explicitBoundsChecks = true,
  girV2Hash = "",
  girV2Valid = 1,
  functions = [],
  hasUnloweredOpcode = false,
  verifiedUnit = undefined,
  postOptRewrite = undefined,
  requireVerifiedUnit = false,
} = {}) {
  const targetVerdict = validateTargetProfileK3({ targetTriple, callConv });
  const codegenVerdict = craneliftCodegenSafetyGateK3({
    enableProbestack,
    deterministicCodegen,
    nanCanonicalization,
    guardPagesEnabled,
    explicitBoundsChecks,
    optLevel,
  });
  const fnList = Array.isArray(functions) ? functions : [];
  const normalizedFns = [];
  for (let i = 0; i < fnList.length; i++) {
    const f = fnList[i];
    if (typeof f === "string") {
      normalizedFns.push({ name: f, params: 0, results: 1 });
    } else if (f && typeof f === "object" && typeof f.name === "string") {
      normalizedFns.push({
        name: f.name,
        params: toIntOrSentinel(f.params, 0),
        results: toIntOrSentinel(f.results, 1),
      });
    }
  }
  normalizedFns.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  let effectiveGirV2Valid = toIntOrSentinel(girV2Valid, -2);
  let effectiveGirV2Hash = typeof girV2Hash === "string" ? girV2Hash : "";
  let activeUnit = verifiedUnit;
  if (postOptRewrite !== undefined) {
    const postOpt = validatePostOptGirV2Rewrite(
      postOptRewrite?.before,
      postOptRewrite?.after,
      postOptRewrite?.witnesses,
      { backendTarget: "cranelift-aot" },
    );
    if (!postOpt.ok) {
      effectiveGirV2Valid = postOpt.verdict === -1 ? -1 : 0;
      activeUnit = null;
    } else {
      if (effectiveGirV2Hash.length === 0) effectiveGirV2Hash = postOpt.afterHash;
      if (activeUnit === undefined) activeUnit = postOpt.verifiedUnit;
    }
  }
  if (requireVerifiedUnit === true || activeUnit !== undefined) {
    const unitCheck = verifyBackendGirV2Unit(activeUnit, {
      expectedAfterHash: effectiveGirV2Hash,
      expectedBackendTarget: "cranelift-aot",
    });
    if (!unitCheck.ok) {
      effectiveGirV2Valid = unitCheck.verdict === -1 || effectiveGirV2Valid === -1 ? -1 : 0;
    }
  }
  const planVerdict = v2AotPolicy.clifLoweringPlanGateK3(
    effectiveGirV2Valid,
    targetVerdict,
    codegenVerdict,
    normalizedFns.length,
    toFlag(hasUnloweredOpcode, -2),
  );

  const manifest = Object.freeze({
    schema: CLIF_LOWERING_PLAN_SCHEMA,
    targetTriple: typeof targetTriple === "string" ? targetTriple : "",
    callConv: typeof callConv === "string" ? callConv : "",
    optLevel: typeof optLevel === "string" ? optLevel : String(optLevel),
    flags: Object.freeze({
      enableProbestack: enableProbestack === true || enableProbestack === 1,
      deterministicCodegen: deterministicCodegen === true || deterministicCodegen === 1,
      nanCanonicalization: nanCanonicalization === true || nanCanonicalization === 1,
      guardPagesEnabled: guardPagesEnabled === true || guardPagesEnabled === 1,
      explicitBoundsChecks: explicitBoundsChecks === true || explicitBoundsChecks === 1,
    }),
    girV2Hash: typeof girV2Hash === "string" ? girV2Hash : "",
    functions: Object.freeze(normalizedFns),
  });
  const canonical = canonicalJson(manifest);
  const digest = sha256Prefixed(canonical);

  return Object.freeze({
    verdict: planVerdict,
    admit: planVerdict === 1,
    targetVerdict,
    codegenVerdict,
    manifest,
    canonicalJson: canonical,
    digest,
  });
}

// --- 2. Verus-Verified Rust Trampoline & Minimal Memory-Owner Admission Gate ---

export function marshalK3ExitCodeK3(ffiReturnCode) {
  return v2AotPolicy.marshalK3ExitCodeK3(toIntOrSentinel(ffiReturnCode, -2));
}

export function verusTrampolineGateK3({
  verusVerified = false,
  verusErrors = 0,
  unverifiedUnsafeCount = 0,
  noUnwindAcrossFfi = false,
  abiHash = "",
  expectedAbiHash = "",
  abiHashMatch,
  stackLimitBytes = DEFAULT_TRAMPOLINE_BOUNDS.maxStackLimitBytes,
  maxStackLimitBytes = DEFAULT_TRAMPOLINE_BOUNDS.maxStackLimitBytes,
  heapLimitBytes = DEFAULT_TRAMPOLINE_BOUNDS.maxHeapLimitBytes,
  maxHeapLimitBytes = DEFAULT_TRAMPOLINE_BOUNDS.maxHeapLimitBytes,
} = {}) {
  const abiK3 =
    abiHashMatch !== undefined
      ? toIntOrSentinel(abiHashMatch, -2)
      : compareDigestPinK3(abiHash, expectedAbiHash);
  return v2AotPolicy.verusTrampolineGateK3(
    toFlag(verusVerified, -2),
    toIntOrSentinel(verusErrors, -1),
    toIntOrSentinel(unverifiedUnsafeCount, -1),
    toFlag(noUnwindAcrossFfi, -2),
    abiK3,
    toIntOrSentinel(stackLimitBytes, -1),
    toIntOrSentinel(maxStackLimitBytes, -1),
    toIntOrSentinel(heapLimitBytes, -1),
    toIntOrSentinel(maxHeapLimitBytes, -1),
  );
}

// --- 3. Source-to-Machine Equivalence & SLSA Provenance Attestation (RD-0782 / RD-1300) ---

export function provenanceAttestationGateK3({
  sourceSha256 = "",
  expectedSourceSha256 = "",
  girV2Hash = "",
  expectedGirV2Hash = "",
  wasmSha256 = "",
  expectedWasmSha256 = "",
  nativeObjSha256 = "",
  expectedNativeObjSha256 = "",
  fixpointBundleHash = "",
  expectedFixpointBundleHash = "",
} = {}) {
  const sK3 = compareDigestPinK3(sourceSha256, expectedSourceSha256);
  const gK3 = compareDigestPinK3(girV2Hash, expectedGirV2Hash);
  const wK3 = compareDigestPinK3(wasmSha256, expectedWasmSha256);
  const nK3 = compareDigestPinK3(nativeObjSha256, expectedNativeObjSha256);
  const fK3 = compareDigestPinK3(fixpointBundleHash, expectedFixpointBundleHash);
  return v2AotPolicy.provenanceAttestationGateK3(sK3, gK3, wK3, nK3, fK3);
}

export function buildSlsaAotProvenance({
  sourceSha256 = "",
  expectedSourceSha256 = "",
  girV2Hash = "",
  expectedGirV2Hash = "",
  wasmSha256 = "",
  expectedWasmSha256 = "",
  nativeObjSha256 = "",
  expectedNativeObjSha256 = "",
  fixpointBundleHash = "",
  expectedFixpointBundleHash = "",
} = {}) {
  const bindings = Object.freeze({
    source: compareDigestPinK3(sourceSha256, expectedSourceSha256),
    girV2: compareDigestPinK3(girV2Hash, expectedGirV2Hash),
    wasm: compareDigestPinK3(wasmSha256, expectedWasmSha256),
    nativeObj: compareDigestPinK3(nativeObjSha256, expectedNativeObjSha256),
    fixpointBundle: compareDigestPinK3(fixpointBundleHash, expectedFixpointBundleHash),
  });
  const verdict = v2AotPolicy.provenanceAttestationGateK3(
    bindings.source,
    bindings.girV2,
    bindings.wasm,
    bindings.nativeObj,
    bindings.fixpointBundle,
  );
  const record = Object.freeze({
    schema: SLSA_AOT_PROVENANCE_SCHEMA,
    sourceSha256: stripSha256Prefix(sourceSha256).toLowerCase(),
    girV2Hash: stripSha256Prefix(girV2Hash).toLowerCase(),
    wasmSha256: stripSha256Prefix(wasmSha256).toLowerCase(),
    nativeObjSha256: stripSha256Prefix(nativeObjSha256).toLowerCase(),
    fixpointBundleHash: stripSha256Prefix(fixpointBundleHash).toLowerCase(),
  });
  const canonical = canonicalJson(record);
  const digest = sha256Prefixed(canonical);
  return Object.freeze({
    verdict,
    admit: verdict === 1,
    bindings,
    record,
    canonicalJson: canonical,
    digest,
  });
}

export function differentialEquivalenceGateK3({
  vectorCount = 0,
  mismatchCount = 0,
  k3DivergenceCount = 0,
  trapDivergenceCount = 0,
} = {}) {
  return v2AotPolicy.differentialEquivalenceGateK3(
    toIntOrSentinel(vectorCount, -1),
    toIntOrSentinel(mismatchCount, -1),
    toIntOrSentinel(k3DivergenceCount, -1),
    toIntOrSentinel(trapDivergenceCount, -1),
  );
}

export function combineAotAdmissionVerdictsK3({
  targetV = 0,
  codegenV = 0,
  trampolineV = 0,
  provenanceV = 0,
  diffParityV = 0,
} = {}) {
  return v2AotPolicy.combineAotAdmissionVerdictsK3(
    toIntOrSentinel(targetV, -2),
    toIntOrSentinel(codegenV, -2),
    toIntOrSentinel(trampolineV, -2),
    toIntOrSentinel(provenanceV, -2),
    toIntOrSentinel(diffParityV, -2),
  );
}

export function buildVerifiedClifLoweringPlan(opts = {}) {
  return buildClifLoweringPlan({ ...opts, requireVerifiedUnit: true });
}

export function evaluateNativeAotAdmission({
  target = {},
  codegen = {},
  trampoline = {},
  provenance = {},
  differential = {},
  verifiedUnit = undefined,
  postOptRewrite = undefined,
  expectedGirV2Hash = undefined,
  requireVerifiedUnit = false,
} = {}) {
  const targetV = validateTargetProfileK3(target);
  const codegenV = craneliftCodegenSafetyGateK3(codegen);
  const trampolineV = verusTrampolineGateK3(trampoline);
  const provenanceV = provenanceAttestationGateK3(provenance);
  const diffParityV = differentialEquivalenceGateK3(differential);
  let postOptV = 1;
  let activeUnit = verifiedUnit;
  let expectedHash = expectedGirV2Hash ?? provenance?.expectedGirV2Hash ?? provenance?.girV2Hash ?? "";
  if (postOptRewrite !== undefined) {
    const postOpt = validatePostOptGirV2Rewrite(
      postOptRewrite?.before,
      postOptRewrite?.after,
      postOptRewrite?.witnesses,
      { backendTarget: "cranelift-aot" },
    );
    postOptV = postOpt.verdict;
    if (postOpt.ok) {
      if (expectedHash.length === 0) expectedHash = postOpt.afterHash;
      if (activeUnit === undefined) activeUnit = postOpt.verifiedUnit;
    } else {
      activeUnit = null;
    }
  }
  let unitV = 1;
  if (requireVerifiedUnit === true || activeUnit !== undefined) {
    const unitCheck = verifyBackendGirV2Unit(activeUnit, {
      expectedAfterHash: expectedHash,
      expectedBackendTarget: "cranelift-aot",
    });
    unitV = unitCheck.verdict;
  }
  const baseVerdict = combineAotAdmissionVerdictsK3({
    targetV,
    codegenV,
    trampolineV,
    provenanceV,
    diffParityV,
  });
  let verdict = baseVerdict;
  if (postOptV === -1 || unitV === -1 || verdict === -1) verdict = -1;
  else if (postOptV === 0 || unitV === 0 || verdict === 0) verdict = 0;
  return Object.freeze({
    verdict,
    admit: verdict === 1,
    gates: Object.freeze({
      targetV,
      codegenV,
      trampolineV,
      provenanceV,
      diffParityV,
      postOptV,
      unitV,
    }),
  });
}

export function evaluateVerifiedNativeAotAdmission(opts = {}) {
  return evaluateNativeAotAdmission({ ...opts, requireVerifiedUnit: true });
}
