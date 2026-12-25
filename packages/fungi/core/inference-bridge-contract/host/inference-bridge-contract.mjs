// inference-bridge-contract.mjs - ESM host adapter for Galerina inference-bridge-contract (@galerina/inference-bridge-contract).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   inference_bridge_contract_token_validators - sha256 hex digest grammar /^[0-9a-f]{64}$/
//   inference_bridge_contract_bounds_policy    - ToInt32 oracle agreement, optional-field presence
//   inference_bridge_contract_policy           - determinism violation, canonical extension tiers,
//                                                canonical number class, manifest validation conditions
//   inference_bridge_contract_contract_policy  - contract admission K3 (kept for compatibility)
// The zero-import loader, scratch-memory scrubbing, and lone-surrogate-safe string equality come
// from @galerina/core-helpers via ./_k3.mjs. The host marshals values in the legacy evaluation
// order (so native TypeError text and getter order are preserved) and builds result objects.
// Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-inference-bridge-contract.
// 0 imports from the legacy TypeScript packages , 0 JS regexes, 0 JS Sets, 0 JS Maps.

import {
  wasm,
  b,
  sha256HexDigestK3,
  literalEqualK3,
} from "./_k3.mjs";

const bp = wasm.boundsPolicy;
const pp = wasm.policy;

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  boundsPolicy: bp,
  policy: pp,
  contractPolicy: wasm.contractPolicy,
});

// Rejection / branch condition: only a verified +1 takes the legacy branch.
// UNKNOWN (0) is handled by the callers below according to the branch polarity.
function yes(verdict) {
  return verdict === 1;
}

// A rejection condition rejects unless WASM verified that it does not hold (-1).
// UNKNOWN (0) fails closed as a rejection.
function rejects(verdict) {
  return verdict !== -1;
}

// ---- from galerina-inference-bridge-contract bridge.js ----
/** Self-check helper: assert a bridge result honours TPL Determinism (Standard 1). */
export function assertDeterminism(result) {
    const isTernary = literalEqualK3(result.technique, "ternary");
    // Legacy short-circuit: result.deterministic is read only when technique === "ternary".
    let deterministicTruthy = 1;
    if (isTernary === 1) deterministicTruthy = b(result.deterministic);
    // UNKNOWN fails closed: a ternary result that is not verified deterministic is a violation.
    if (isTernary !== -1 && rejects(pp.determinismViolationK3(isTernary, deterministicTruthy))) {
        throw new Error(`[CITIZEN_STANDARD_VIOLATION]: ternary bridge '${result.bridgeId}' reported ` +
            `non-deterministic result — Standard 1 (TPL Determinism) is mandatory on the ternary path`);
    }
}

// ---- from galerina-inference-bridge-contract manifest.js ----
/**
 * Canonical number encoder for the attestation pre-image. Finite numbers are emitted
 * unchanged (so existing attested hashes are byte-preserved); NON-finite values map to
 * DISTINCT sentinel strings so a malformed NaN- vs Infinity-valued field can never collide
 * to a single pre-image (JSON.stringify renders BOTH NaN and Infinity as the lossy literal
 * `null`). Defence-in-depth - validateManifestShape also rejects non-finite numeric fields.
 */
function canonNum(x) {
    const finite = Number.isFinite(x);
    if (finite) return x;
    const nan = Number.isNaN(x);
    // Legacy evaluates x > 0 only when x is neither finite nor NaN.
    let positive = 0;
    if (!nan) positive = b(x > 0);
    const cls = pp.canonNumClass(b(finite), b(nan), positive);
    if (cls === 1) return x;
    if (cls === 2) return "\u0000NaN";
    if (cls === 3) return "\u0000+Inf";
    return "\u0000-Inf";
}
/**
 * Deterministic, field-ordered serialisation - the pre-image the Tower hashes and
 * signs. Stable ordering guarantees the same manifest always yields the same hash.
 */
export function canonicalManifestString(m) {
    const fields = [
        m.bridgeId, m.packageName, m.packageHash, m.nativeAddonHash ?? "",
        m.sourceEngine, m.precision ?? "", m.layoutVersion, m.hardwareIdentity,
        m.determinismMode, m.certificationProfile,
    ];
    // Extension fields are appended in a FIXED order ONLY when the manifest uses any of
    // them - so an existing inference-domain manifest (none set, precision present)
    // serializes byte-for-byte as before, and its attested hash is unchanged.
    const hasOldExt = m.domain !== undefined || m.tolerance !== undefined ||
        m.pinnedEnvHash !== undefined || m.backendArtifactHash !== undefined;
    const hasMeasuredExt = m.comparabilityHash !== undefined || m.measuredFidelity !== undefined ||
        m.minFidelity !== undefined || m.toleranceWitness !== undefined;
    const hasDeclExt = m.quantizationMethod !== undefined;
    // Extension TIERS appended in a fixed order; a later tier forces the earlier (padded) tiers
    // so the layout stays monotonic. A manifest that sets NO extension field serializes as the
    // base-10 pre-image, and adding only an earlier tier never pulls in a later one - so existing
    // inference/ffsim attested hashes are byte-unaffected.
    if (yes(pp.appendOldExtensionTierK3(b(hasOldExt), b(hasMeasuredExt), b(hasDeclExt)))) {
        fields.push(m.domain ?? "", m.tolerance === undefined ? "" : canonNum(m.tolerance), m.pinnedEnvHash ?? "", m.backendArtifactHash ?? "");
    }
    if (yes(pp.appendMeasuredExtensionTierK3(b(hasMeasuredExt), b(hasDeclExt)))) {
        fields.push(m.comparabilityHash ?? "", m.measuredFidelity === undefined ? "" : canonNum(m.measuredFidelity), m.minFidelity === undefined ? "" : canonNum(m.minFidelity), yes(pp.witnessTruthyK3(b(m.toleranceWitness)))
            ? `${canonNum(m.toleranceWitness.redundancyN)}:${canonNum(m.toleranceWitness.epsilonMeasured)}:${canonNum(m.toleranceWitness.stdDev)}:${m.toleranceWitness.noiseModelId}`
            : "");
    }
    if (yes(pp.appendDeclaredExtensionTierK3(b(hasDeclExt)))) {
        fields.push(m.quantizationMethod ?? "");
    }
    return JSON.stringify(fields);
}

// Optional fidelity in [0, 1]: range comparisons are observed only for numbers.
function optionalUnitIntervalInvalidK3(value) {
    const present = value !== undefined;
    if (!present) return pp.optionalUnitIntervalInvalidK3(0, 0, 0, 0);
    const isNumber = typeof value === "number";
    if (!isNumber) return pp.optionalUnitIntervalInvalidK3(1, 0, 0, 0);
    return pp.optionalUnitIntervalInvalidK3(1, 1, b(value >= 0), b(value <= 1));
}

// Witness bound: the bound comparison is observed only when the value is finite.
function witnessBoundInvalidK3(value, boundOk) {
    const finite = Number.isFinite(value);
    if (!finite) return pp.witnessBoundInvalidK3(0, 0);
    return pp.witnessBoundInvalidK3(1, b(boundOk(value)));
}

/**
 * Structural validation (no crypto). Confirms required fields are present and
 * well-formed (hashes are 64-hex), and that a certified manifest is not in
 * `unverified` determinism mode. Returns { ok, reason }.
 */
export function validateManifestShape(m) {
    if (rejects(pp.requiredFieldMissingK3(b(m.bridgeId))))
        return { ok: false, reason: "missing bridgeId" };
    if (rejects(pp.requiredFieldMissingK3(b(m.packageName))))
        return { ok: false, reason: "missing packageName" };
    if (rejects(pp.requiredDigestInvalidK3(sha256HexDigestK3(m.packageHash))))
        return { ok: false, reason: "packageHash is not a sha256 hex digest" };
    if (yes(bp.fieldPresentK3(b(m.nativeAddonHash !== undefined))) && rejects(pp.requiredDigestInvalidK3(sha256HexDigestK3(m.nativeAddonHash)))) {
        return { ok: false, reason: "nativeAddonHash is not a sha256 hex digest" };
    }
    if (yes(bp.fieldPresentK3(b(m.pinnedEnvHash !== undefined))) && rejects(pp.requiredDigestInvalidK3(sha256HexDigestK3(m.pinnedEnvHash)))) {
        return { ok: false, reason: "pinnedEnvHash is not a sha256 hex digest" };
    }
    if (yes(bp.fieldPresentK3(b(m.backendArtifactHash !== undefined))) && rejects(pp.requiredDigestInvalidK3(sha256HexDigestK3(m.backendArtifactHash)))) {
        return { ok: false, reason: "backendArtifactHash is not a sha256 hex digest" };
    }
    if (rejects(pp.requiredFieldMissingK3(b(m.layoutVersion))))
        return { ok: false, reason: "missing layoutVersion" };
    if (rejects(pp.certifiedUnverifiedK3(literalEqualK3(m.certificationProfile, "certified"), literalEqualK3(m.determinismMode, "unverified")))) {
        return { ok: false, reason: "certified bridge cannot be determinismMode=unverified" };
    }
    // Non-finite numeric fields alias under serialization (NaN/Infinity both -> JSON `null`), which
    // would let two distinct manifests share one attestation pre-image. Reject unconditionally -
    // regardless of determinismMode - so the pre-image stays injective. (measuredFidelity/minFidelity
    // are already finiteness-rejected by their [0,1] range checks below.)
    const toleranceDefined = m.tolerance !== undefined;
    // Legacy short-circuit: Number.isFinite(m.tolerance) is evaluated only when defined.
    let toleranceFinite = 0;
    if (toleranceDefined) toleranceFinite = b(Number.isFinite(m.tolerance));
    if (rejects(pp.definedNonFiniteK3(b(toleranceDefined), toleranceFinite))) {
        return { ok: false, reason: "tolerance must be a finite number" };
    }
    // RATIFIED (ffsim section 13.1) - a "tolerance" backend is admissible (incl. certified) ONLY when
    // FULLY PINNED. Fail-closed: any missing pin -> invalid. This is what makes a non-bit-exact
    // backend safe under certified mode (integrity stays on the deterministic core; see
    // galerina-ext-bridge-quantum-design.md section 9.2).
    if (yes(pp.toleranceModeK3(literalEqualK3(m.determinismMode, "tolerance")))) {
        const isNumber = typeof m.tolerance === "number";
        const finite = isNumber && Number.isFinite(m.tolerance);
        let positive = 0;
        if (finite) positive = b(m.tolerance > 0);
        if (rejects(pp.toleranceNotPositiveFiniteK3(b(isNumber), b(finite), positive))) {
            return { ok: false, reason: "determinismMode=tolerance requires a finite positive tolerance" };
        }
        if (rejects(bp.fieldUndefinedK3(b(m.pinnedEnvHash !== undefined)))) {
            return { ok: false, reason: "determinismMode=tolerance requires pinnedEnvHash (env not pinned)" };
        }
        if (rejects(bp.fieldUndefinedK3(b(m.backendArtifactHash !== undefined)))) {
            return { ok: false, reason: "determinismMode=tolerance requires backendArtifactHash (backend not pinned)" };
        }
    }
    // -- measured "calibration-as-attestation" checks (#201) - additive, fail-closed --
    // Only constrain manifests that OPT IN by setting a measured field; existing manifests
    // (no measured fields) are unaffected.
    if (yes(bp.fieldPresentK3(b(m.comparabilityHash !== undefined))) && rejects(pp.requiredDigestInvalidK3(sha256HexDigestK3(m.comparabilityHash)))) {
        return { ok: false, reason: "comparabilityHash is not a sha256 hex digest" };
    }
    if (rejects(optionalUnitIntervalInvalidK3(m.measuredFidelity))) {
        return { ok: false, reason: "measuredFidelity must be a number in [0,1]" };
    }
    if (yes(pp.minFidelityDeclaredK3(b(m.minFidelity !== undefined)))) {
        if (rejects(optionalUnitIntervalInvalidK3(m.minFidelity))) {
            return { ok: false, reason: "minFidelity must be a number in [0,1]" };
        }
        // A declared fidelity FLOOR demands a measured value at or above it (fail-closed):
        // you cannot claim a floor you did not measure.
        if (rejects(pp.floorUnprovenK3(b(m.measuredFidelity !== undefined)))) {
            return { ok: false, reason: "minFidelity declared but measuredFidelity is missing (floor unproven)" };
        }
        if (rejects(pp.belowFloorK3(b(m.measuredFidelity < m.minFidelity)))) {
            return { ok: false, reason: `measuredFidelity ${m.measuredFidelity} is below the declared minFidelity ${m.minFidelity}` };
        }
    }
    if (yes(pp.witnessPresentK3(b(m.toleranceWitness !== undefined)))) {
        const w = m.toleranceWitness;
        if (rejects(witnessBoundInvalidK3(w.redundancyN, (x) => x >= 1))) {
            return { ok: false, reason: "toleranceWitness.redundancyN must be a finite number >= 1" };
        }
        if (rejects(witnessBoundInvalidK3(w.epsilonMeasured, (x) => x > 0))) {
            return { ok: false, reason: "toleranceWitness.epsilonMeasured must be a finite number > 0" };
        }
        if (rejects(witnessBoundInvalidK3(w.stdDev, (x) => x >= 0))) {
            return { ok: false, reason: "toleranceWitness.stdDev must be a finite number >= 0" };
        }
        if (rejects(pp.requiredFieldMissingK3(b(w.noiseModelId)))) {
            return { ok: false, reason: "toleranceWitness.noiseModelId is required" };
        }
        // CORE INVARIANT (idea-mining #3): a tolerance backend may NOT claim a tighter band
        // than it measured - the declared `tolerance` must be >= the witnessed epsilon.
        const modeEq = literalEqualK3(m.determinismMode, "tolerance");
        let numberFlag = 0;
        let tighterFlag = 0;
        if (modeEq === 1) {
            numberFlag = b(typeof m.tolerance === "number");
            if (numberFlag === 1) tighterFlag = b(m.tolerance < w.epsilonMeasured);
        }
        if (rejects(pp.declaredTighterThanWitnessK3(modeEq, numberFlag, tighterFlag))) {
            return {
                ok: false,
                reason: `declared tolerance ${m.tolerance} is tighter than the measured witness epsilon ${w.epsilonMeasured}`,
            };
        }
    }
    return { ok: true };
}

// ---- from galerina-inference-bridge-contract oracle.js ----
/** Compare a candidate bridge result against the oracle's result for the same op. */
export function oracleAgrees(candidate, reference) {
    // Ternary determinism is bit-exact on the scaled integer accumulator.
    const candidateI32 = candidate.value | 0;
    const referenceI32 = reference.value | 0;
    return bp.oracleAgreesK3(candidateI32, referenceI32) === 1;
}
