import { k3if } from "./_k3.mjs";
export const TOWER_PROFILE_GOVERNANCE = "tower.governance.v1";
export const TOWER_COMPOSITION_CLI_CHECK = "cli-check";
export const CLI_CHECK_ALLOWED_STEMS = Object.freeze([
    "governance",
    "product-profiles",
    "trit-gates",
    "three-valued-governance",
    "epistemic-type-state",
    "ai-governance",
    "compiled-policy",
    "gate-cache",
    "governance-enforcer",
]);
export const GOVERNANCE_PROFILE_MODULES = CLI_CHECK_ALLOWED_STEMS;
export const CLI_CHECK_PERMITTED_EXTERNALS = Object.freeze([
    "node:crypto",
]);
export const KERNEL_ALLOWED_STEMS = Object.freeze([
    "kernel",
    "tower-runtime",
    "plugin-sandbox",
    "plugin-manifest",
    "audit-logger",
    "bridge-attestation",
]);
export const KERNEL_PERMITTED_EXTERNALS = Object.freeze([
    "node:crypto",
    "node:fs",
    "node:path",
    "node:util",
]);
export const GOVERNANCE_ALLOWED_STEMS = Object.freeze([
    ...new Set([...KERNEL_ALLOWED_STEMS, ...CLI_CHECK_ALLOWED_STEMS]),
]);
export const TPL_ALLOWED_STEMS = Object.freeze([
    "tpl", "tpl-simulator", "trit-gates",
]);
export const PHOTONIC_ALLOWED_STEMS = Object.freeze([
    "photonic", "photonic-admission", "substrate-model", "substrate-snapshot",
    "substrate-erasure", "deadzone-dispatcher", "three-valued-governance", "trit-gates",
]);
export const CUSTODY_ALLOWED_STEMS = Object.freeze([
    "custody", "lease", "quorum", "key-rotation", "capability-grant", "bridge-attestation",
    "registry-key-rotation", "registry-public-verifier", "snapshot-key-provider",
    "three-valued-governance", "trit-gates",
]);
export const DATAPLANE_ALLOWED_STEMS = Object.freeze([
    "dataplane", "data-plane-border", "partial-return", "transport-fsm",
    "three-valued-governance", "trit-gates",
]);
export const INFERENCE_ALLOWED_STEMS = Object.freeze([
    "inference", "product-constructors", "hybrid-engine", "precision-strategy",
    "bridge/interface", "bridge/stub-provider", "tower-runtime", "plugin-sandbox",
    "plugin-manifest", "audit-logger", "bridge-attestation", "capability-grant",
    "compiled-policy", "governance-enforcer", "tpl-simulator", "trit-gates",
]);
export const PRODUCT_STEMS = Object.freeze({
    kernel: KERNEL_ALLOWED_STEMS,
    governance: CLI_CHECK_ALLOWED_STEMS,
    inference: INFERENCE_ALLOWED_STEMS,
    tpl: TPL_ALLOWED_STEMS,
    photonic: PHOTONIC_ALLOWED_STEMS,
    custody: CUSTODY_ALLOWED_STEMS,
    dataplane: DATAPLANE_ALLOWED_STEMS,
});
export const TOWER_COMPOSITION_IDS = Object.freeze([
    "cli-check",
    "certified",
    "air-gap",
    "photonic",
    "registry",
    "api-data",
    "full-lab",
]);
function clusters(...ids) {
    return Object.freeze(ids);
}
export const COMPOSITION_CLUSTERS = Object.freeze({
    "cli-check": clusters("governance"),
    certified: clusters("kernel", "governance", "inference"),
    "air-gap": clusters("kernel", "governance", "inference", "tpl"),
    photonic: clusters("governance", "photonic"),
    registry: clusters("kernel", "custody"),
    "api-data": clusters("governance", "dataplane"),
    "full-lab": clusters("kernel", "governance", "inference", "tpl", "photonic", "custody", "dataplane"),
});
export function compositionClusters(id) {
    if (k3if(!Object.hasOwn(COMPOSITION_CLUSTERS, id))) {
        throw new Error(`ERR_TOWER_COMPOSITION_UNKNOWN: undeclared union '${id}'`);
    }
    return COMPOSITION_CLUSTERS[id];
}
export const PRODUCT_EXTERNALS = Object.freeze({
    kernel: KERNEL_PERMITTED_EXTERNALS,
    governance: CLI_CHECK_PERMITTED_EXTERNALS,
    inference: KERNEL_PERMITTED_EXTERNALS,
    tpl: Object.freeze([]),
    photonic: Object.freeze(["node:crypto", "node:util/types"]),
    custody: Object.freeze(["node:crypto"]),
    dataplane: Object.freeze([]),
});
export const KERNEL_FORBIDDEN_MODULES = Object.freeze([
    "tpl-simulator",
    "photonic-admission",
    "substrate-model",
    "substrate-snapshot",
    "substrate-erasure",
    "deadzone-dispatcher",
    "hybrid-engine",
    "precision-strategy",
    "lease",
    "quorum",
    "key-rotation",
    "capability-grant",
    "registry-key-rotation",
    "registry-public-verifier",
    "snapshot-key-provider",
    "data-plane-border",
    "partial-return",
    "transport-fsm",
]);
export const GOVERNANCE_FORBIDDEN_MODULES = Object.freeze([
    "hybrid-engine",
    "precision-strategy",
    "tpl-simulator",
    "photonic-admission",
    "substrate-model",
    "substrate-snapshot",
    "substrate-erasure",
    "deadzone-dispatcher",
    "tower-runtime",
    "plugin-sandbox",
    "plugin-manifest",
    "audit-logger",
    "lease",
    "quorum",
    "key-rotation",
    "capability-grant",
    "bridge-attestation",
    "registry-key-rotation",
    "registry-public-verifier",
    "snapshot-key-provider",
    "data-plane-border",
    "partial-return",
    "transport-fsm",
]);
export function moduleStem(filePath) {
    const normalized = filePath.replace(/\\/g, "/");
    const base = normalized.slice(normalized.lastIndexOf("/") + 1);
    return base.replace(/\.(js|ts|mjs|cjs)$/, "");
}
export function forbiddenProfileModules(loadedFiles, forbidden = GOVERNANCE_FORBIDDEN_MODULES) {
    const found = new Set();
    for (const file of loadedFiles) {
        const stem = moduleStem(file);
        if (k3if(forbidden.includes(stem)))
            found.add(stem);
    }
    return [...found].sort();
}
