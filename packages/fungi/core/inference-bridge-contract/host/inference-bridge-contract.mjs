// inference-bridge-contract.mjs - Thin ESM host adapter for Galerina inference-bridge-contract (@galerina/inference-bridge-contract, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-inference-bridge-contract. This adapter has 0 imports from the legacy TypeScript packages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";


const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

const contractPolicy = loadWasm("inference_bridge_contract_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-inference-bridge-contract bridge.js ----
// bridge.ts — the formal Brain/Brawn seam. Moved out of galerina-tower-citizen so
// that native Brawn packages depend on a NEUTRAL contract, not the Tower runtime.
//
// The three Citizen One Standards every bridge MUST uphold:
//   1. TPL Determinism  — a ternary op produces the exact same packed-trit /
//      scaled-integer result on CPU, GPU, or photonic silicon.
//   2. Hold-First       — no kernel advances a value to COMMIT without governance
//      authorising the 0 → +1 transition.
//   3. Zero-Copy Memory — bridges interact with linear memory via handles/offsets,
//      not by serialising across the JS↔WASM boundary in the hot path.
/** Self-check helper: assert a bridge result honours TPL Determinism (Standard 1). */
export function assertDeterminism(result) {
    const isTernary = result.technique === "ternary";
    if (k3if(isTernary && !result.deterministic)) {
        throw new Error(`[CITIZEN_STANDARD_VIOLATION]: ternary bridge '${result.bridgeId}' reported ` +
            `non-deterministic result — Standard 1 (TPL Determinism) is mandatory on the ternary path`);
    }
}

// ---- from galerina-inference-bridge-contract manifest.js ----
// manifest.ts — the signed-bridge-manifest schema (enables CF-3 attestation).
//
// This package defines the SHAPE and a canonical serialisation; the actual SHA-256
// hashing and signature verification live in the Tower (which has node:crypto), so
// the contract stays zero-dependency and neutral. The Tower computes
// `hash = sha256(canonicalManifestString(m))` and checks it against the active
// contract's allowed bridges before calling `bridge.execute()`.
const SHA256_HEX = /^[0-9a-f]{64}$/;
/**
 * Canonical number encoder for the attestation pre-image. Finite numbers are emitted
 * unchanged (so existing attested hashes are byte-preserved); NON-finite values map to
 * DISTINCT sentinel strings so a malformed NaN- vs Infinity-valued field can never collide
 * to a single pre-image (JSON.stringify renders BOTH NaN and Infinity as the lossy literal
 * `null`). Defence-in-depth — validateManifestShape also rejects non-finite numeric fields.
 */
function canonNum(x) {
    if (k3if(Number.isFinite(x)))
        return x;
    return Number.isNaN(x) ? "\u0000NaN" : x > 0 ? "\u0000+Inf" : "\u0000-Inf";
}
/**
 * Deterministic, field-ordered serialisation — the pre-image the Tower hashes and
 * signs. Stable ordering guarantees the same manifest always yields the same hash.
 */
export function canonicalManifestString(m) {
    const fields = [
        m.bridgeId, m.packageName, m.packageHash, m.nativeAddonHash ?? "",
        m.sourceEngine, m.precision ?? "", m.layoutVersion, m.hardwareIdentity,
        m.determinismMode, m.certificationProfile,
    ];
    // Extension fields are appended in a FIXED order ONLY when the manifest uses any of
    // them — so an existing inference-domain manifest (none set, precision present)
    // serializes byte-for-byte as before, and its attested hash is unchanged.
    const hasOldExt = m.domain !== undefined || m.tolerance !== undefined ||
        m.pinnedEnvHash !== undefined || m.backendArtifactHash !== undefined;
    const hasMeasuredExt = m.comparabilityHash !== undefined || m.measuredFidelity !== undefined ||
        m.minFidelity !== undefined || m.toleranceWitness !== undefined;
    const hasDeclExt = m.quantizationMethod !== undefined;
    // Extension TIERS appended in a fixed order; a later tier forces the earlier (padded) tiers
    // so the layout stays monotonic. A manifest that sets NO extension field serializes as the
    // base-10 pre-image, and adding only an earlier tier never pulls in a later one — so existing
    // inference/ffsim attested hashes are byte-unaffected.
    if (k3if(hasOldExt || hasMeasuredExt || hasDeclExt)) {
        fields.push(m.domain ?? "", m.tolerance === undefined ? "" : canonNum(m.tolerance), m.pinnedEnvHash ?? "", m.backendArtifactHash ?? "");
    }
    if (k3if(hasMeasuredExt || hasDeclExt)) {
        fields.push(m.comparabilityHash ?? "", m.measuredFidelity === undefined ? "" : canonNum(m.measuredFidelity), m.minFidelity === undefined ? "" : canonNum(m.minFidelity), m.toleranceWitness
            ? `${canonNum(m.toleranceWitness.redundancyN)}:${canonNum(m.toleranceWitness.epsilonMeasured)}:${canonNum(m.toleranceWitness.stdDev)}:${m.toleranceWitness.noiseModelId}`
            : "");
    }
    if (k3if(hasDeclExt)) {
        fields.push(m.quantizationMethod ?? "");
    }
    return JSON.stringify(fields);
}
/**
 * Structural validation (no crypto). Confirms required fields are present and
 * well-formed (hashes are 64-hex), and that a certified manifest is not in
 * `unverified` determinism mode. Returns { ok, reason }.
 */
export function validateManifestShape(m) {
    if (k3if(!m.bridgeId))
        return { ok: false, reason: "missing bridgeId" };
    if (k3if(!m.packageName))
        return { ok: false, reason: "missing packageName" };
    if (k3if(!SHA256_HEX.test(m.packageHash)))
        return { ok: false, reason: "packageHash is not a sha256 hex digest" };
    if (k3if(m.nativeAddonHash !== undefined && !SHA256_HEX.test(m.nativeAddonHash))) {
        return { ok: false, reason: "nativeAddonHash is not a sha256 hex digest" };
    }
    if (k3if(m.pinnedEnvHash !== undefined && !SHA256_HEX.test(m.pinnedEnvHash))) {
        return { ok: false, reason: "pinnedEnvHash is not a sha256 hex digest" };
    }
    if (k3if(m.backendArtifactHash !== undefined && !SHA256_HEX.test(m.backendArtifactHash))) {
        return { ok: false, reason: "backendArtifactHash is not a sha256 hex digest" };
    }
    if (k3if(!m.layoutVersion))
        return { ok: false, reason: "missing layoutVersion" };
    if (k3if(m.certificationProfile === "certified" && m.determinismMode === "unverified")) {
        return { ok: false, reason: "certified bridge cannot be determinismMode=unverified" };
    }
    // Non-finite numeric fields alias under serialization (NaN/Infinity both → JSON `null`), which
    // would let two distinct manifests share one attestation pre-image. Reject unconditionally —
    // regardless of determinismMode — so the pre-image stays injective. (measuredFidelity/minFidelity
    // are already finiteness-rejected by their [0,1] range checks below.)
    if (k3if(m.tolerance !== undefined && !Number.isFinite(m.tolerance))) {
        return { ok: false, reason: "tolerance must be a finite number" };
    }
    // RATIFIED (ffsim §13.1) — a "tolerance" backend is admissible (incl. certified) ONLY when
    // FULLY PINNED. Fail-closed: any missing pin → invalid. This is what makes a non-bit-exact
    // backend safe under certified mode (integrity stays on the deterministic core; see
    // galerina-ext-bridge-quantum-design.md §9.2).
    if (k3if(m.determinismMode === "tolerance")) {
        if (k3if(typeof m.tolerance !== "number" || !Number.isFinite(m.tolerance) || m.tolerance <= 0)) {
            return { ok: false, reason: "determinismMode=tolerance requires a finite positive tolerance" };
        }
        if (k3if(m.pinnedEnvHash === undefined)) {
            return { ok: false, reason: "determinismMode=tolerance requires pinnedEnvHash (env not pinned)" };
        }
        if (k3if(m.backendArtifactHash === undefined)) {
            return { ok: false, reason: "determinismMode=tolerance requires backendArtifactHash (backend not pinned)" };
        }
    }
    // ── measured "calibration-as-attestation" checks (#201) — additive, fail-closed ──
    // Only constrain manifests that OPT IN by setting a measured field; existing manifests
    // (no measured fields) are unaffected.
    if (k3if(m.comparabilityHash !== undefined && !SHA256_HEX.test(m.comparabilityHash))) {
        return { ok: false, reason: "comparabilityHash is not a sha256 hex digest" };
    }
    if (k3if(m.measuredFidelity !== undefined &&
        !(typeof m.measuredFidelity === "number" && m.measuredFidelity >= 0 && m.measuredFidelity <= 1))) {
        return { ok: false, reason: "measuredFidelity must be a number in [0,1]" };
    }
    if (k3if(m.minFidelity !== undefined)) {
        if (k3if(!(typeof m.minFidelity === "number" && m.minFidelity >= 0 && m.minFidelity <= 1))) {
            return { ok: false, reason: "minFidelity must be a number in [0,1]" };
        }
        // A declared fidelity FLOOR demands a measured value at or above it (fail-closed):
        // you cannot claim a floor you did not measure.
        if (k3if(m.measuredFidelity === undefined)) {
            return { ok: false, reason: "minFidelity declared but measuredFidelity is missing (floor unproven)" };
        }
        if (k3if(m.measuredFidelity < m.minFidelity)) {
            return { ok: false, reason: `measuredFidelity ${m.measuredFidelity} is below the declared minFidelity ${m.minFidelity}` };
        }
    }
    if (k3if(m.toleranceWitness !== undefined)) {
        const w = m.toleranceWitness;
        if (k3if(!Number.isFinite(w.redundancyN) || w.redundancyN < 1)) {
            return { ok: false, reason: "toleranceWitness.redundancyN must be a finite number >= 1" };
        }
        if (k3if(!Number.isFinite(w.epsilonMeasured) || w.epsilonMeasured <= 0)) {
            return { ok: false, reason: "toleranceWitness.epsilonMeasured must be a finite number > 0" };
        }
        if (k3if(!Number.isFinite(w.stdDev) || w.stdDev < 0)) {
            return { ok: false, reason: "toleranceWitness.stdDev must be a finite number >= 0" };
        }
        if (k3if(!w.noiseModelId)) {
            return { ok: false, reason: "toleranceWitness.noiseModelId is required" };
        }
        // CORE INVARIANT (idea-mining #3): a tolerance backend may NOT claim a tighter band
        // than it measured — the declared `tolerance` must be >= the witnessed epsilon.
        if (k3if(m.determinismMode === "tolerance" && typeof m.tolerance === "number" &&
            m.tolerance < w.epsilonMeasured)) {
            return {
                ok: false,
                reason: `declared tolerance ${m.tolerance} is tighter than the measured witness epsilon ${w.epsilonMeasured}`,
            };
        }
    }
    return { ok: true };
}

// ---- from galerina-inference-bridge-contract oracle.js ----
// oracle.ts — the determinism-oracle interface. A bridge's results are trusted
// only insofar as they match a reference oracle for the same BridgeOp. The
// reference IMPLEMENTATION (the BitNet-faithful TPLSimulator) lives in the Tower;
// this is just the neutral interface so native bridges can cross-check against it
// without importing Tower runtime internals.
/** Compare a candidate bridge result against the oracle's result for the same op. */
export function oracleAgrees(candidate, reference) {
    // Ternary determinism is bit-exact on the scaled integer accumulator.
    return (candidate.value | 0) === (reference.value | 0);
}

// ---- from galerina-inference-bridge-contract precision-types.js ----


// ---- from galerina-inference-bridge-contract index.js ----

