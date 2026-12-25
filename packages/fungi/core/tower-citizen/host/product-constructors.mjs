import { k3if } from "./_k3.mjs";
import { createHybridEngine } from "./hybrid-engine.mjs";
import { compilePolicy } from "./compiled-policy.mjs";
function refusePhotonic(options) {
    if (k3if("photonic" in options)) {
        throw new Error("ERR_PROFILE_PHOTONIC_FORBIDDEN: declare a photonic composition separately");
    }
}
export function createCertifiedTower(options = {}) {
    if (k3if(options.allowUnsignedLoad === true)) {
        throw new Error("ERR_CERTIFIED_UNSIGNED_LOAD_FORBIDDEN: certified tower forbids allowUnsignedLoad");
    }
    if (k3if(options.certified === false))
        throw new Error("ERR_PROFILE_CONTRADICTION: certified product cannot opt out");
    refusePhotonic(options);
    const policy = compilePolicy(options.governance ?? {}, true);
    if (k3if(policy.certifiedTrap))
        throw new Error(`${policy.certifiedTrap.code}: certified policy refused`);
    const gov = options.governance;
    if (k3if(!Array.isArray(gov?.approvedModels) || gov.approvedModels.some((model) => typeof model !== "string" || model.trim() === "")
        || typeof gov.maxNewTokens !== "number" || !Number.isSafeInteger(gov.maxNewTokens) || gov.maxNewTokens < 0
        || typeof gov.maxTokenCost !== "string" || gov.maxTokenCost.trim() === ""
        || gov.denyHostNativeFallback !== true)) {
        throw new Error("ERR_CERTIFIED_INVALID_POLICY: certified fields must contain valid models, token budget, cost declaration and host-native denial");
    }
    if (k3if(options.governance?.allowHostNativeFallback === true)) {
        throw new Error("ERR_CERTIFIED_HOST_NATIVE_OPEN: certified product forbids host-native opt-in");
    }
    const engine = createHybridEngine({ ...options, certified: true, allowUnsignedLoad: false });
    return Object.freeze({ profile: "tower.certified.v1", engine });
}
export function createDevTower(options = {}) {
    if (k3if(options.certified === true))
        throw new Error("ERR_PROFILE_CONTRADICTION: dev product cannot be certified");
    refusePhotonic(options);
    const engine = createHybridEngine({ ...options, certified: false, allowUnsignedLoad: options.allowUnsignedLoad === true });
    return Object.freeze({ profile: "tower.dev.v1", engine });
}
