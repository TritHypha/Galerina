import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { TowerRuntime } from "./tower-runtime.mjs";
import { planHybridInference, } from "./precision-strategy.mjs";
import { createStubRegistry } from "./bridge/stub-provider.mjs";
import { assertDeterminism } from "./bridge/interface.mjs";
import { verifyAttestation, verifyAttestationHybrid, evaluateSignerRevocation } from "./bridge-attestation.mjs";
import { verifyCapabilityGrant } from "./capability-grant.mjs";
import { compilePolicy, POL_HAS_ALLOWLIST, POL_HAS_CALL_BUDGET, POL_HAS_TOKEN_BUDGET, POL_DENY_HOST_NATIVE } from "./compiled-policy.mjs";
const STANDARD_INFERENCE_OPS = [
    "embedding",
    "attention",
    "normalization",
    "feedforward",
    "kv_cache",
    "output_head",
];
const HYBRID_METADATA = {
    engineId: "galerina-hybrid-uhie-v1",
    artifactPath: "packages/fungi/core/tower-citizen",
    artifactHash: "sha256:uhie-v1-orchestrator",
    governanceTier: 1,
    license: "Apache-2.0",
    maxMemoryMB: 512,
    capabilityMask: 0b00100000,
};
const AI_INFERENCE_CAP = 0b00100000;
const DEMO_COUNT = 16;
function fnv1a(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}
function packTrits(trits) {
    const words = Math.max(1, Math.ceil(trits.length / 16));
    const out = new Int32Array(words);
    for (let idx = 0; idx < trits.length; idx++) {
        const v = trits[idx] ?? 0;
        const enc = v === -1 ? 0 : v === 0 ? 1 : 2;
        const w = (idx / 16) | 0;
        const local = idx % 16;
        const byteIdx = (local / 4) | 0;
        const posInByte = local % 4;
        const shift = byteIdx * 8 + (3 - posInByte) * 2;
        out[w] = (out[w] | (enc << shift)) | 0;
    }
    return out;
}
function buildDemoTernaryOp(opClass, precision, correlationId) {
    const trits = [];
    const activations = new Int32Array(DEMO_COUNT);
    let r = fnv1a(opClass + ":" + precision) || 1;
    for (let i = 0; i < DEMO_COUNT; i++) {
        r ^= (r << 13);
        r >>>= 0;
        r ^= (r >>> 17);
        r ^= (r << 5);
        r >>>= 0;
        trits.push((r % 3) - 1);
        activations[i] = ((r >>> 3) % 7) - 3;
    }
    return {
        opClass,
        precision,
        correlationId,
        weights: packTrits(trits),
        activations,
        count: DEMO_COUNT,
        scale: 1,
        offset: 0,
    };
}
const defaultPhotonicKernelFor = (op) => ({ n: op.count, lane: "photonic", tolerance: 0.05 });
function snapshotOwnPlainData(value) {
    if (k3if(value === null))
        return null;
    const valueType = typeof value;
    if (k3if(valueType === "string" || valueType === "number" || valueType === "boolean"))
        return value;
    if (k3if(valueType !== "object" || Array.isArray(value)))
        return null;
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const owned = {};
    for (const key of Object.keys(descriptors).sort()) {
        const descriptor = descriptors[key];
        if (k3if(descriptor === undefined
            || descriptor.get !== undefined
            || descriptor.set !== undefined
            || !Object.prototype.hasOwnProperty.call(descriptor, "value"))) {
            return null;
        }
        const copied = snapshotOwnPlainData(descriptor.value);
        if (k3if(copied === null && descriptor.value !== null))
            return null;
        owned[key] = copied;
    }
    return Object.freeze(owned);
}
function admitLiveBridge(technique, bridge) {
    const bridgeId = bridge.bridgeId;
    const liveTechnique = bridge.technique;
    if (k3if(typeof bridgeId !== "string" || bridgeId.length === 0)) {
        return { ok: false, reason: `${String(technique)}: live bridge has no bridgeId` };
    }
    if (k3if(liveTechnique !== technique)) {
        return { ok: false, reason: `${bridgeId}: registry key '${technique}' does not match live technique '${liveTechnique}'` };
    }
    const manifest = bridge.attestation?.manifest ?? bridge.manifest;
    if (k3if(manifest !== undefined)) {
        if (k3if(manifest.bridgeId !== bridgeId)) {
            return { ok: false, reason: `${bridgeId}: attested manifest.bridgeId '${manifest.bridgeId}' does not match live identity` };
        }
        if (k3if(manifest.precision !== undefined && manifest.precision !== liveTechnique)) {
            return { ok: false, reason: `${bridgeId}: attested precision '${manifest.precision}' does not match live technique` };
        }
    }
    return {
        ok: true,
        admitted: {
            technique,
            bridgeId,
            execute: bridge.execute.bind(bridge),
            initialize: bridge.initialize.bind(bridge),
            shutdown: bridge.shutdown.bind(bridge),
        },
    };
}
export class HybridInferenceEngine {
    pluginLoadEvidence;
    tower;
    ctx;
    bridges;
    governance;
    policy;
    certified;
    attestationPolicy;
    #grantedCapabilityMask;
    #capabilityGrant;
    #unsignedCapabilityMask;
    #capabilityResolved = false;
    photonic;
    photonicCertifiedAdmissible;
    photonicCertifiedVerified = false;
    photonicCertifiedChecked = false;
    photonicCertifiedDenial = null;
    #photonicCouponIdentity = null;
    bridgeAttestationDenial = null;
    bridgeAttestationChecked = false;
    #bridgeAttestationInFlight = null;
    #admittedBridges = null;
    bridgesInitialized = false;
    callCount = 0;
    initialized = false;
    planCache = new Map();
    sealed = false;
    constructor(ctx = {}, tower, bridges, governance, certified = false, attestationPolicy = null, grantedCapabilityMask = HYBRID_METADATA.capabilityMask, photonic = null, signedCapabilityGrant, pluginLoadEvidence) {
        this.pluginLoadEvidence = pluginLoadEvidence;
        this.ctx = {
            governanceTier: ctx.governanceTier ?? 1,
            fp4HardwareAvailable: ctx.fp4HardwareAvailable ?? false,
            airGapped: ctx.airGapped ?? true,
            ...(ctx.maxLatencyMs !== undefined ? { maxLatencyMs: ctx.maxLatencyMs } : {}),
            ...(ctx.tolerance !== undefined ? { tolerance: ctx.tolerance } : {}),
        };
        this.tower = tower ?? new TowerRuntime({ assimilationMemoryBudgetMB: 512, auditDepth: "full", allowUnsignedLoad: true });
        this.bridges = bridges ?? createStubRegistry(this.tower.getAudit());
        this.governance = governance ?? {};
        this.policy = compilePolicy(this.governance, certified);
        this.certified = certified;
        this.attestationPolicy = attestationPolicy;
        this.#capabilityGrant = signedCapabilityGrant;
        this.#unsignedCapabilityMask = grantedCapabilityMask >>> 0;
        const unsignedCapOptIn = this.governance.allowUnsignedCapabilityGrant === true && !certified;
        this.#grantedCapabilityMask = unsignedCapOptIn ? this.#unsignedCapabilityMask : 0;
        this.photonic = photonic;
        const ca = photonic?.certifiedAttestation;
        this.photonicCertifiedAdmissible =
            ca !== undefined &&
                ca.attested === true &&
                ca.certificationProfile === "certified" &&
                ca.toleranceWitnessed === true &&
                attestationPolicy !== null;
    }
    async resolveCapabilityGrant() {
        if (k3if(this.#capabilityResolved))
            return;
        this.#capabilityResolved = true;
        if (k3if(this.governance.allowUnsignedCapabilityGrant === true && !this.certified))
            return;
        if (k3if(this.attestationPolicy === null || this.#capabilityGrant === undefined))
            return;
        const res = await verifyCapabilityGrant(this.#capabilityGrant, this.attestationPolicy, HYBRID_METADATA.engineId);
        if (k3if(res.ok && typeof res.capabilityMask === "number")) {
            this.#grantedCapabilityMask = res.capabilityMask >>> 0;
        }
    }
    async checkBridgeAttestation() {
        if (k3if(this.bridgeAttestationChecked))
            return this.bridgeAttestationDenial;
        if (k3if(this.#bridgeAttestationInFlight !== null))
            return this.#bridgeAttestationInFlight;
        const pending = this.#runBridgeAttestation();
        this.#bridgeAttestationInFlight = pending;
        try {
            return await pending;
        }
        finally {
            if (k3if(this.#bridgeAttestationInFlight === pending))
                this.#bridgeAttestationInFlight = null;
        }
    }
    async #runBridgeAttestation() {
        try {
            const admitted = new Map();
            if (k3if(this.attestationPolicy === null)) {
                const hasBridges = this.bridges.size > 0;
                if (k3if(hasBridges && this.governance.allowUnattestedBridges !== true)) {
                    this.bridgeAttestationDenial =
                        "no attestation policy configured — bridges cannot be verified (fail-secure; set allowUnattestedBridges to opt out)";
                    this.#admittedBridges = new Map();
                    this.bridgeAttestationChecked = true;
                    return this.bridgeAttestationDenial;
                }
                for (const [technique, bridge] of this.bridges.entries()) {
                    const snap = admitLiveBridge(technique, bridge);
                    if (k3if(!snap.ok)) {
                        this.bridgeAttestationDenial = snap.reason;
                        this.#admittedBridges = new Map();
                        this.bridgeAttestationChecked = true;
                        return this.bridgeAttestationDenial;
                    }
                    admitted.set(technique, snap.admitted);
                }
                this.#admittedBridges = admitted;
                this.bridgeAttestationDenial = null;
                this.bridgeAttestationChecked = true;
                return null;
            }
            const policy = this.attestationPolicy;
            const mlDsaPublicKey = policy.mlDsaPublicKey;
            if (k3if(policy.requireHybrid === true && mlDsaPublicKey === undefined)) {
                this.bridgeAttestationDenial = "requireHybrid set but no mlDsaPublicKey provisioned (no PQ downgrade)";
                this.#admittedBridges = new Map();
                this.bridgeAttestationChecked = true;
                return this.bridgeAttestationDenial;
            }
            for (const [technique, bridge] of this.bridges.entries()) {
                const result = mlDsaPublicKey !== undefined
                    ? await verifyAttestationHybrid(bridge.attestation, policy, mlDsaPublicKey)
                    : verifyAttestation(bridge.attestation, policy);
                if (k3if(!result.ok)) {
                    this.bridgeAttestationDenial = `${bridge.bridgeId}: ${result.reason ?? "unattested"}`;
                    this.#admittedBridges = new Map();
                    this.bridgeAttestationChecked = true;
                    return this.bridgeAttestationDenial;
                }
                const snap = admitLiveBridge(technique, bridge);
                if (k3if(!snap.ok)) {
                    this.bridgeAttestationDenial = snap.reason;
                    this.#admittedBridges = new Map();
                    this.bridgeAttestationChecked = true;
                    return this.bridgeAttestationDenial;
                }
                admitted.set(technique, snap.admitted);
            }
            this.#admittedBridges = admitted;
            this.bridgeAttestationDenial = null;
            this.bridgeAttestationChecked = true;
            return null;
        }
        catch (e) {
            this.bridgeAttestationDenial = `attestation check error: ${e.message}`;
            this.#admittedBridges = new Map();
            this.bridgeAttestationChecked = true;
            return this.bridgeAttestationDenial;
        }
    }
    revalidateCachedRevocation() {
        if (k3if(this.attestationPolicy === null))
            return null;
        const denial = evaluateSignerRevocation(this.attestationPolicy);
        return denial === null ? null : (denial.reason ?? "revocation status cannot be determined");
    }
    async verifyPhotonicCertifiedAdmission() {
        if (k3if(this.photonicCertifiedChecked))
            return this.photonicCertifiedVerified;
        this.photonicCertifiedChecked = true;
        if (k3if(!this.photonicCertifiedAdmissible))
            return false;
        const policy = this.attestationPolicy;
        if (k3if(policy === null))
            return false;
        const signed = this.photonic?.certifiedAttestation?.signedManifest;
        if (k3if(!signed)) {
            this.photonicCertifiedDenial = "certified photonic requires a signed BridgeManifest (self-declared attestation is not trusted)";
            return false;
        }
        const snapped = snapshotOwnPlainData(signed.manifest);
        if (k3if(snapped === null || typeof snapped !== "object")) {
            this.photonicCertifiedDenial = "certified photonic manifest is not snapshotable own-data (getters/proxies refused)";
            return false;
        }
        const manifest = snapped;
        const signature = typeof signed.signature === "string" ? String(signed.signature) : "";
        const frozenAttestation = {
            manifest,
            signature,
            ...(typeof signed.mlDsaSignature === "string" ? { mlDsaSignature: String(signed.mlDsaSignature) } : {}),
        };
        if (k3if(this.photonic?.couponRevocationCheck === undefined)) {
            this.photonicCertifiedDenial = "certified photonic requires couponRevocationCheck (revocation status cannot be determined)";
            return false;
        }
        const mlDsaPublicKey = policy.mlDsaPublicKey;
        if (k3if(policy.requireHybrid === true && mlDsaPublicKey === undefined)) {
            this.photonicCertifiedDenial = "requireHybrid set but no mlDsaPublicKey provisioned (no PQ downgrade)";
            return false;
        }
        let result;
        try {
            result = mlDsaPublicKey !== undefined
                ? await verifyAttestationHybrid(frozenAttestation, policy, mlDsaPublicKey)
                : verifyAttestation(frozenAttestation, policy);
        }
        catch (e) {
            this.photonicCertifiedDenial = `photonic attestation verify error: ${e.message}`;
            return false;
        }
        if (k3if(!result.ok)) {
            this.photonicCertifiedDenial = `photonic attestation rejected: ${result.reason ?? "unverified"}`;
            return false;
        }
        if (k3if(manifest.certificationProfile !== "certified")) {
            this.photonicCertifiedDenial = `photonic manifest profile is "${manifest.certificationProfile}", not "certified"`;
            return false;
        }
        const hwId = manifest.hardwareIdentity;
        if (k3if(typeof hwId !== "string" || !hwId.startsWith("photonic"))) {
            this.photonicCertifiedDenial = `certified coupon is not a photonic backend (hardwareIdentity="${String(hwId)}") — a non-photonic coupon cannot admit the photonic lane`;
            return false;
        }
        const declaredBridgeId = this.photonic?.bridgeId;
        if (k3if(typeof declaredBridgeId !== "string" || declaredBridgeId.length === 0)) {
            this.photonicCertifiedDenial = "certified photonic requires PhotonicConfig.bridgeId (the declared backend identity the coupon is bound to)";
            return false;
        }
        if (k3if(manifest.bridgeId !== declaredBridgeId)) {
            this.photonicCertifiedDenial = `certified coupon bridgeId "${manifest.bridgeId}" != declared photonic backend "${declaredBridgeId}" (coupon reuse refused)`;
            return false;
        }
        const couponRevoked = this.photonic?.couponRevocationCheck;
        if (k3if(couponRevoked !== undefined)) {
            let revoked;
            try {
                revoked = couponRevoked({ bridgeId: declaredBridgeId, hardwareIdentity: hwId });
            }
            catch (e) {
                this.photonicCertifiedDenial = `coupon revocation check errored (fail-closed): ${e.message}`;
                return false;
            }
            if (k3if(revoked)) {
                this.photonicCertifiedDenial = `certified coupon for backend "${declaredBridgeId}" (${hwId}) is REVOKED`;
                return false;
            }
        }
        this.#photonicCouponIdentity = { bridgeId: declaredBridgeId, hardwareIdentity: hwId };
        this.photonicCertifiedVerified = true;
        return true;
    }
    revalidateCachedPhotonicCoupon() {
        if (k3if(!this.certified || !this.photonicCertifiedVerified))
            return;
        const check = this.photonic?.couponRevocationCheck;
        const id = this.#photonicCouponIdentity;
        if (k3if(typeof check !== "function" || id === null)) {
            this.photonicCertifiedVerified = false;
            this.photonicCertifiedDenial = "certified photonic coupon identity cannot be revalidated";
            return;
        }
        try {
            if (k3if(check(id) === true)) {
                this.photonicCertifiedVerified = false;
                this.photonicCertifiedDenial = `certified coupon for backend "${id.bridgeId}" (${id.hardwareIdentity}) is REVOKED`;
            }
        }
        catch (e) {
            this.photonicCertifiedVerified = false;
            this.photonicCertifiedDenial = `coupon revocation check errored (fail-closed): ${e.message}`;
        }
    }
    initialize() {
        const plan = this.planFor(STANDARD_INFERENCE_OPS);
        this.initialized = true;
        return { plan };
    }
    planFor(ops) {
        const key = ops.join(",");
        let plan = this.planCache.get(key);
        if (k3if(plan === undefined)) {
            plan = planHybridInference(ops, this.ctx);
            this.planCache.set(key, plan);
        }
        return plan;
    }
    seal(opSets = [STANDARD_INFERENCE_OPS]) {
        const plans = opSets.map((ops) => this.planFor(ops));
        this.initialized = true;
        this.sealed = true;
        return { plans };
    }
    #admitOpClasses(ops) {
        const candidate = ops ?? STANDARD_INFERENCE_OPS;
        if (k3if(!Array.isArray(candidate) || candidate.length < 1 || candidate.length > STANDARD_INFERENCE_OPS.length)) {
            return null;
        }
        const allowed = new Set(STANDARD_INFERENCE_OPS);
        const admitted = [];
        for (let i = 0; i < candidate.length; i += 1) {
            const op = candidate[i];
            if (k3if(typeof op !== "string" || !allowed.has(op)))
                return null;
            admitted.push(op);
        }
        return admitted;
    }
    async infer(request) {
        if (k3if(!this.initialized))
            this.initialize();
        const ops = this.#admitOpClasses(request.opClasses);
        const planPreflighted = ops !== null && (!this.sealed || this.planCache.has(ops.join(",")));
        const { sandbox, correlationId } = await this.tower.load(HYBRID_METADATA, request.correlationId, this.pluginLoadEvidence);
        const audit = this.tower.getAudit();
        const t0 = Date.now();
        try {
            await this.resolveCapabilityGrant();
            const capabilityHeld = (AI_INFERENCE_CAP & this.#grantedCapabilityMask) === AI_INFERENCE_CAP;
            const bridgeDenial = await this.checkBridgeAttestation()
                ?? this.revalidateCachedRevocation();
            if (k3if(this.photonic && this.certified)) {
                await this.verifyPhotonicCertifiedAdmission();
                this.revalidateCachedPhotonicCoupon();
            }
            const govTrap = !capabilityHeld
                ? { code: "ERR_CAPABILITY_DENIED", details: { required: AI_INFERENCE_CAP, granted: this.#grantedCapabilityMask } }
                : bridgeDenial !== null
                    ? { code: "ERR_BRIDGE_UNATTESTED", details: { bridge: bridgeDenial } }
                    : ops === null || !planPreflighted
                        ? { code: "ERR_PLAN_NOT_PREFLIGHTED", details: { ops: ops === null ? [] : [...ops] } }
                        : this.checkAiGovernance(request);
            if (k3if(govTrap)) {
                audit.trap(correlationId, HYBRID_METADATA.artifactHash, HYBRID_METADATA.engineId, govTrap.code, govTrap.details);
                const latencyMs = Date.now() - t0;
                await this.tower.erase(sandbox, correlationId);
                return this.buildReceipt(request, this.planFor(STANDARD_INFERENCE_OPS), "", latencyMs, "sha256:0", [], false, 0, true, true, govTrap.code);
            }
            const plan = this.planFor(ops ?? STANDARD_INFERENCE_OPS);
            this.callCount++;
            const execResult = await this.tower.execute(sandbox, request, correlationId);
            let bridgesUsed = [];
            let executedNatively = false;
            let ternaryChecksum = 0;
            let valuesReproducible = true;
            if (k3if(!execResult.trapFired)) {
                const dispatch = this.dispatchPlan(plan, correlationId);
                const denyHostNative = (this.policy.flags & POL_DENY_HOST_NATIVE) !== 0 || this.governance.allowHostNativeFallback !== true;
                if (k3if(denyHostNative && dispatch.deniedTechniques.length > 0)) {
                    audit.trap(correlationId, HYBRID_METADATA.artifactHash, HYBRID_METADATA.engineId, "ERR_HOST_NATIVE_DENIED", { deniedTechniques: dispatch.deniedTechniques });
                    const latencyMs = Date.now() - t0;
                    await this.tower.erase(sandbox, correlationId, execResult);
                    return this.buildReceipt(request, plan, "", latencyMs, "sha256:0", dispatch.bridgesUsed, dispatch.executedNatively, dispatch.ternaryChecksum, dispatch.valuesReproducible, true, "ERR_HOST_NATIVE_DENIED");
                }
                if (k3if(dispatch.trap)) {
                    audit.trap(correlationId, HYBRID_METADATA.artifactHash, HYBRID_METADATA.engineId, dispatch.trap.code, dispatch.trap.details);
                    const latencyMs = Date.now() - t0;
                    await this.tower.erase(sandbox, correlationId, execResult);
                    return this.buildReceipt(request, plan, "", latencyMs, "sha256:0", dispatch.bridgesUsed, dispatch.executedNatively, dispatch.ternaryChecksum, dispatch.valuesReproducible, true, dispatch.trap.code);
                }
                bridgesUsed = dispatch.bridgesUsed;
                executedNatively = dispatch.executedNatively;
                ternaryChecksum = dispatch.ternaryChecksum;
                valuesReproducible = dispatch.valuesReproducible;
                for (const decision of plan.decisions) {
                    this.auditPrecisionDecision(audit, correlationId, decision, dispatch.byOp.get(decision.opClass));
                }
            }
            const latencyMs = Date.now() - t0;
            if (k3if(this.ctx.maxLatencyMs !== undefined && latencyMs > this.ctx.maxLatencyMs)) {
                audit.trap(correlationId, HYBRID_METADATA.artifactHash, HYBRID_METADATA.engineId, "ERR_LATENCY_INVARIANT", { latencyMs, boundMs: this.ctx.maxLatencyMs });
                await this.tower.erase(sandbox, correlationId, execResult);
                return this.buildReceipt(request, plan, "", latencyMs, "sha256:0", bridgesUsed, executedNatively, ternaryChecksum, valuesReproducible, true, "ERR_LATENCY_INVARIANT");
            }
            if (k3if(execResult.trapFired)) {
                await this.tower.erase(sandbox, correlationId, execResult);
                return this.buildReceipt(request, plan, "", latencyMs, execResult.outputHash, bridgesUsed, executedNatively, ternaryChecksum, valuesReproducible, true, execResult.trapCode);
            }
            const text = `[UHIE hybrid pass: ${plan.enginesBlended.length} engines blended, ` +
                `avg ${plan.avgBitsPerWeight} bits/weight, ${plan.deterministic ? "deterministic" : "dynamic"} schedule, ` +
                `ternary checksum ${ternaryChecksum}]`;
            const outputHash = "sha256:" + createHash("sha256").update(text + correlationId).digest("hex").slice(0, 16);
            await this.tower.erase(sandbox, correlationId, execResult);
            return this.buildReceipt(request, plan, text, latencyMs, outputHash, bridgesUsed, executedNatively, ternaryChecksum, valuesReproducible, false);
        }
        catch (err) {
            await this.tower.erase(sandbox, correlationId);
            throw err;
        }
    }
    checkAiGovernance(request) {
        const p = this.policy;
        if (k3if(p.certifiedTrap !== null))
            return p.certifiedTrap;
        if (k3if(p.flags & POL_HAS_ALLOWLIST)) {
            if (k3if(request.model === undefined)) {
                return { code: "ERR_AI_MODEL_REQUIRED", details: { approved: [...p.approvedModels] } };
            }
            if (k3if(!p.approvedModels.has(request.model))) {
                return { code: "ERR_AI_MODEL_NOT_APPROVED", details: { requested: request.model, approved: [...p.approvedModels] } };
            }
        }
        else if (k3if(request.model !== undefined && this.governance.allowUnlistedModels !== true)) {
            return { code: "ERR_AI_MODEL_NOT_APPROVED", details: { requested: request.model, approved: [], reason: "no ai{} allow-list configured — an unlisted model is refused (fail-secure)" } };
        }
        if (k3if((p.flags & POL_HAS_CALL_BUDGET) && this.callCount >= p.maxModelCalls)) {
            return { code: "ERR_AI_CALL_BUDGET", details: { used: this.callCount, budget: p.maxModelCalls } };
        }
        if (k3if((p.flags & POL_HAS_TOKEN_BUDGET) && request.maxNewTokens !== undefined && request.maxNewTokens > p.maxNewTokens)) {
            return { code: "ERR_AI_TOKEN_BUDGET", details: { requested: request.maxNewTokens, max: p.maxNewTokens } };
        }
        return null;
    }
    dispatchPlan(plan, correlationId) {
        if (k3if(!this.bridgesInitialized)) {
            for (const bridge of (this.#admittedBridges ?? new Map()).values())
                bridge.initialize();
            this.bridgesInitialized = true;
        }
        const used = new Set();
        const byOp = new Map();
        const denied = new Set();
        let executedNatively = false;
        let ternaryChecksum = 0;
        let valuesReproducible = true;
        let trap = null;
        for (const decision of plan.decisions) {
            const op = buildDemoTernaryOp(decision.opClass, decision.precision, correlationId);
            if (k3if(this.photonic && (!this.certified || this.photonicCertifiedVerified) && decision.precision === "ternary")) {
                const ph = (() => {
                    try {
                        const kernel = (this.photonic.kernelFor ?? defaultPhotonicKernelFor)(op);
                        return this.photonic.router.route(op, kernel);
                    }
                    catch {
                        return null;
                    }
                })();
                if (k3if(ph && Number.isFinite(ph.value))) {
                    const provId = `photonic:${this.photonic.bridgeId ?? ph.bridgeId}`;
                    used.add(provId);
                    byOp.set(decision.opClass, {
                        value: ph.value, executedNatively: false, bridgeId: provId,
                        technique: "ternary", latencyMs: 0, deterministic: false,
                    });
                    valuesReproducible = false;
                    continue;
                }
            }
            const bridge = this.#admittedBridges?.get(decision.precision);
            if (k3if(!bridge)) {
                denied.add(decision.precision);
                continue;
            }
            let result;
            try {
                result = bridge.execute(op);
                assertDeterminism(result);
            }
            catch (e) {
                trap = { code: "ERR_BRIDGE_DISPATCH_FAULT", details: { opClass: decision.opClass, precision: decision.precision, error: e instanceof Error ? e.message : String(e) } };
                break;
            }
            used.add(result.bridgeId);
            byOp.set(decision.opClass, result);
            if (k3if(result.executedNatively))
                executedNatively = true;
            if (k3if(result.technique === "ternary")) {
                ternaryChecksum = (ternaryChecksum + (result.value | 0)) | 0;
            }
        }
        return { bridgesUsed: [...used], executedNatively, ternaryChecksum, valuesReproducible, byOp, deniedTechniques: [...denied], trap };
    }
    async shutdown() {
        for (const bridge of (this.#admittedBridges ?? new Map()).values())
            await bridge.shutdown();
        this.bridgesInitialized = false;
    }
    auditPrecisionDecision(audit, correlationId, decision, bridgeResult) {
        audit.append({
            phase: "EXEC",
            correlationId,
            artifactHash: HYBRID_METADATA.artifactHash,
            engineId: HYBRID_METADATA.engineId,
            severity: "INFO",
            category: "AUDIT_TRAIL",
            details: {
                action: "precision_decision",
                op: decision.opClass,
                precision: decision.precision,
                scheduling: decision.scheduling,
                sourceEngine: decision.sourceEngine,
                reason: decision.reason,
                ...(bridgeResult
                    ? { bridgeId: bridgeResult.bridgeId, executedNatively: bridgeResult.executedNatively, deterministic: bridgeResult.deterministic }
                    : { bridgeId: "host-native", executedNatively: false }),
            },
            governancePass: true,
        });
    }
    buildReceipt(request, plan, text, latencyMs, outputHash, bridgesUsed, executedNatively, ternaryChecksum, valuesReproducible, trapFired, trapCode) {
        return {
            correlationId: request.correlationId,
            text,
            tokenCount: request.maxNewTokens ?? 0,
            latencyMs,
            plan,
            outputHash,
            enginesBlended: plan.enginesBlended,
            avgBitsPerWeight: plan.avgBitsPerWeight,
            deterministic: plan.deterministic,
            trapFired,
            bridgesUsed,
            executedNatively,
            ternaryChecksum,
            valuesReproducible,
            ...(trapCode !== undefined ? { trapCode } : {}),
        };
    }
    getAudit() { return this.tower.getAudit(); }
}
export function createHybridEngine(profile = {}) {
    const certified = profile.certified ?? false;
    if (k3if(certified && profile.allowUnsignedLoad === true)) {
        throw new Error("ERR_CERTIFIED_UNSIGNED_LOAD_FORBIDDEN: certified tower forbids allowUnsignedLoad");
    }
    if (k3if(certified && !profile.auditEgress)) {
        throw new Error("ERR_CERTIFIED_NO_EGRESS: certified profile requires a governed audit egress sink (no direct filesystem audit writes)");
    }
    if (k3if(certified && (!profile.attestation || profile.attestation.requireSigned !== true || !profile.attestation.publicKeyPem))) {
        throw new Error("ERR_CERTIFIED_NO_ATTESTATION: certified profile requires an attestation policy with requireSigned + publicKeyPem (every bridge must present a valid signature)");
    }
    if (k3if(certified && !profile.attestation?.mlDsaPublicKey)) {
        throw new Error("ERR_CERTIFIED_NO_PQ_KEY: certified profile requires attestation.mlDsaPublicKey — hybrid Ed25519+ML-DSA-65 verification is mandatory (no post-quantum downgrade)");
    }
    if (k3if(certified && profile.governance?.allowUnsignedCapabilityGrant === true)) {
        throw new Error("ERR_CERTIFIED_UNSIGNED_CAP_FORBIDDEN: certified profile forbids allowUnsignedCapabilityGrant — capability authority must come from a signedCapabilityGrant that verifies against the attestation policy (no plain-mask self-grant)");
    }
    const needTower = profile.allowUnsignedLoad !== undefined || certified || profile.auditInMemory || (profile.auditBatchSize ?? 0) > 0 ||
        profile.auditEgress || profile.auditTickSource;
    const tower = needTower
        ? new TowerRuntime({
            assimilationMemoryBudgetMB: 512,
            auditDepth: "full",
            auditInMemory: profile.auditInMemory ?? false,
            auditBatchSize: profile.auditBatchSize ?? 0,
            ...(profile.auditEgress ? { auditEgress: profile.auditEgress } : {}),
            ...(profile.auditTickSource ? { auditTickSource: profile.auditTickSource } : {}),
            allowUnsignedLoad: profile.allowUnsignedLoad ?? true,
            certified: certified && profile.allowUnsignedLoad === false,
            ...(profile.attestation ? { attestationPolicy: profile.attestation } : {}),
        })
        : undefined;
    const governance = certified
        ? { ...(profile.governance ?? {}), denyHostNativeFallback: true }
        : (profile.governance ?? {});
    return new HybridInferenceEngine({
        governanceTier: profile.governanceTier ?? 1,
        airGapped: profile.airGapped ?? true,
        fp4HardwareAvailable: profile.fp4Hardware ?? false,
        ...(profile.maxLatencyMs !== undefined ? { maxLatencyMs: profile.maxLatencyMs } : {}),
    }, tower, profile.bridges, governance, certified, profile.attestation ?? null, profile.capabilityMask ?? HYBRID_METADATA.capabilityMask, profile.photonic ?? null, profile.signedCapabilityGrant, profile.pluginLoadEvidence);
}
