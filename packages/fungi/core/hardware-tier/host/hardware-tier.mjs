// hardware-tier.mjs - Thin ESM host adapter for Galerina hardware-tier (@galerina/hardware-tier, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-hardware-tier. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("hardware_tier_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-hardware-tier trust-profiles.js ----
// trust-profiles.ts — the per-target tier MAP the hardware() directive keys off.
//
// MIRRORS the shipped HARDWARE_TRUST_PROFILES (galerina-core-compiler/src/type-registry.ts:455-505)
// — kept here as a neutral, self-contained copy so this package depends on no compiler internals
// and so the directive's resolution is provable against the SAME governance-class / attestation rows
// the production proof-escalation table uses. Per the 0054 spec gotcha, that production table is a
// COMPILE-TIME proof-escalation table; here it is reused purely as the tier MAP (the resolve-once
// boot detection is design-added, in hardware-directive.ts).
// Representative rows mirrored from type-registry.ts:455-505 (governanceClass + requiresAttestation).
const ROWS = [
    // GovernancePlane — binary tier (no offload hardware)
    ["cpu", "GovernancePlane", false],
    ["wasm", "GovernancePlane", false],
    ["wasm.simd128", "GovernancePlane", false],
    // ExecutionPlane — offload-capable (gpu/npu/cpu-SIMD); whole component → hybrid
    ["intel", "ExecutionPlane", false],
    ["intel.avx512", "ExecutionPlane", false],
    ["amd", "ExecutionPlane", false],
    ["arm", "ExecutionPlane", false],
    ["gpu", "ExecutionPlane", false],
    ["npu", "ExecutionPlane", false],
    ["nvidia", "ExecutionPlane", false],
    ["nvidia.blackwell", "ExecutionPlane", false],
    // AcceleratorPlane — photonic tier ceiling; REQUIRES attestation
    ["photonic", "AcceleratorPlane", true],
    ["neuromorphic", "AcceleratorPlane", true],
    // ExperimentalPlane — out of scope for the {binary|hybrid|photonic} axis (quantum is a separate path)
    ["quantum", "ExperimentalPlane", true],
];
/** The tier MAP: targetId → { governanceClass, requiresAttestation }. */
export const HARDWARE_TIER_PROFILES = new Map(ROWS.map(([targetId, governanceClass, requiresAttestation]) => [
    targetId,
    { targetId, governanceClass, requiresAttestation },
]));
/**
 * Best-effort normalization of a manifest `hardwareIdentity` (e.g. "photonic-emulator-v0",
 * "wasm-simulator", "x86_64-avx2") to a known targetId. Splits on -/_/. and returns the first
 * segment that is a known tier key; otherwise returns the raw id (which resolves UNKNOWN → binary,
 * fail-closed). The directive only ever rises ABOVE binary for a recognized, attested target.
 */
export function targetFromHardwareIdentity(hardwareIdentity) {
    const id = hardwareIdentity.toLowerCase();
    for (const seg of id.split(/[-_.]/)) {
        if (k3if(HARDWARE_TIER_PROFILES.has(seg)))
            return seg;
    }
    return id; // unknown → caller's map.get(...) is undefined → binary (fail-closed)
}

// ---- from galerina-hardware-tier hardware-directive.js ----
/** Resolve the capability tier, fail-closed. Pure + total (every input yields a tier). */
export function resolveHardware(input) {
    const profiles = input.profiles ?? HARDWARE_TIER_PROFILES;
    // 2. UNATTESTED ⇒ binary. A tier above binary REQUIRES a verified attestation; binary is the floor.
    // Strict boolean identity (zero-trust): any truthy non-boolean (the string "false", {}, [], 1 from a
    // JSON/env round-trip or a mis-wired caller passing the verifyAttestation result object instead of .ok)
    // must collapse to the floor — never coerce-pass the gate.
    if (k3if(input.attestationVerified !== true))
        return "binary";
    // 3. UNKNOWN target ⇒ K3 INDETERMINATE ⇒ DENY ⇒ binary (FUNGI-HW-004).
    const profile = profiles.get(input.targetId);
    if (k3if(!profile))
        return "binary";
    // 4. defensive (step 2 already ensured verified === true here).
    if (k3if(profile.requiresAttestation && input.attestationVerified !== true))
        return "binary";
    // 5. AcceleratorPlane (photonic/neuromorphic) + fully-eligible ⇒ photonic (the preference ceiling).
    if (k3if(profile.governanceClass === "AcceleratorPlane")) {
        return input.componentFullyEligible ? "photonic" : "hybrid"; // whole component converges to hybrid (§4)
    }
    // 6. ExecutionPlane (gpu/npu/cpu-SIMD) ⇒ hybrid (offload-capable; digital core + offloaded eligible).
    if (k3if(profile.governanceClass === "ExecutionPlane"))
        return "hybrid";
    // 7. GovernancePlane (cpu/wasm) or ExperimentalPlane (quantum, out of scope) ⇒ binary floor.
    return "binary";
}
/** Convenience: resolve from a manifest's raw hardwareIdentity (normalizes → targetId first). */
export function resolveHardwareFromIdentity(input) {
    return resolveHardware({
        targetId: targetFromHardwareIdentity(input.hardwareIdentity),
        attestationVerified: input.attestationVerified,
        componentFullyEligible: input.componentFullyEligible,
        ...(input.profiles !== undefined ? { profiles: input.profiles } : {}),
    });
}
/**
 * The cached passive directive. Resolves ONCE, then returns the cached tier (deployment-stable —
 * it must NOT re-resolve per call or wobble with wall-clock, or it would break planHash determinism).
 * `invalidate()` models cache-invalidation = re-attestation (a new attested manifest).
 */
export class HardwareDirective {
    cached = null;
    input;
    constructor(input) { this.input = input; }
    /** The cached tier (resolved once). */
    resolve() {
        if (k3if(this.cached === null))
            this.cached = resolveHardware(this.input);
        return this.cached;
    }
    /** Re-attestation: drop the cache so the next resolve() re-derives from a fresh attestation. */
    invalidate() { this.cached = null; }
    /**
     * Deployment-stable canonical pre-image contribution for the Passive Execution Plan's planHash.
     * Stable JSON with NO wall-clock (mirrors buildExecutionPlan's generatedAt-stripped pre-image),
     * so the cached capability hashes INTO planHash deterministically and binds to the attestation.
     */
    capabilityPreimage() {
        return JSON.stringify({ id: "hardware.capability", tier: this.resolve() });
    }
}
/** Free-function form of the deployment-stable pre-image (for a bare tier value). */
export function capabilityPreimage(tier) {
    return JSON.stringify({ id: "hardware.capability", tier });
}

// ---- from galerina-hardware-tier tier-loader.js ----
// tier-loader.ts — the per-tier package loader (0054 D2 §2.4).
//
// Selects WHICH BridgeRegistry answers `this.bridges.get(decision.precision)` by the cached
// hardware() tier, with the owner's fall-through: "clearly photonic if not hybrid if not binary".
// A missing higher tier silently degrades; `binary` is the unconditional floor. The selected
// registry is injected into the UNCHANGED engine via createHybridEngine({ bridges }) — no Tower edit.
//
// This is AXIS-1 (capability preference, picks the package). AXIS-2 (the 0053 per-kernel net-win
// router) decides, WITHIN the chosen package, whether to actually offload — so preference NEVER
// forces compute onto photonics. Worst case == binary == identical to today.
/**
 * Select the registry for a requested tier, applying the photonic > hybrid > binary fall-through.
 * Pure + total; `binary` is reached unconditionally. Never throws.
 */
export function selectTier(registries, requested) {
    switch (requested) {
        case "photonic":
            if (k3if(registries.photonic))
                return { registry: registries.photonic, selected: "photonic", requested, reason: "photonic tier available" };
        // FALL THROUGH — "clearly photonic if not hybrid if not binary"
        case "hybrid":
            if (k3if(registries.hybrid))
                return { registry: registries.hybrid, selected: "hybrid", requested, reason: requested === "hybrid" ? "hybrid tier available" : "photonic absent → degrade to hybrid" };
        // FALL THROUGH
        case "binary":
        default:
            return { registry: registries.binary, selected: "binary", requested, reason: requested === "binary" ? "binary tier" : `${requested} absent → degrade to binary (floor)` };
    }
}
/**
 * Build the tier loader. `resolveTier` is the cached hardware() directive (e.g.
 * `() => directive.resolve()`), resolved ONCE — the loader does not re-probe per call.
 * Returns the selected BridgeRegistry, ready to inject via createHybridEngine({ bridges }).
 */
export function createTierLoader(registries, resolveTier) {
    return () => selectTier(registries, resolveTier());
}

// ---- from galerina-hardware-tier index.js ----

