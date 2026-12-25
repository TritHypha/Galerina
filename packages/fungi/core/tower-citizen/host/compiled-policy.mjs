import { compiledPolicy } from "./_k3.mjs";
export const POL_HAS_ALLOWLIST = 0b00001;
export const POL_DENY_HOST_NATIVE = 0b00010;
export const POL_HAS_CALL_BUDGET = 0b00100;
export const POL_HAS_TOKEN_BUDGET = 0b01000;
export const POL_HAS_COST_CEILING = 0b10000;
const CERTIFIED_TRAPS = {
    1: { code: "ERR_CERTIFIED_NO_ALLOWLIST", details: { reason: "certified mode requires a non-empty approved_models allow-list" } },
    2: { code: "ERR_CERTIFIED_NO_TOKEN_BUDGET", details: { reason: "certified mode requires ai{ max_tokens }" } },
    3: { code: "ERR_CERTIFIED_NO_COST_CEILING", details: { reason: "certified mode requires ai{ max_token_cost }" } },
    4: { code: "ERR_CERTIFIED_HOST_NATIVE_OPEN", details: { reason: "certified mode forbids host-native fallback" } },
};
export function compilePolicy(gov, certified) {
    const approvedModels = new Set(gov.approvedModels ?? []);
    const hasAllowlist = approvedModels.size > 0 ? 1 : 0;
    const denyHostNative = gov.denyHostNativeFallback ? 1 : 0;
    const hasCallBudget = gov.maxModelCalls !== undefined ? 1 : 0;
    const hasTokenBudget = gov.maxNewTokens !== undefined ? 1 : 0;
    const hasCostCeiling = gov.maxTokenCost !== undefined ? 1 : 0;
    const flags = compiledPolicy.compilePolicyFlags(hasAllowlist, denyHostNative, hasCallBudget, hasTokenBudget, hasCostCeiling);
    const trapCode = compiledPolicy.certifiedTrapCode(certified ? 1 : 0, hasAllowlist, hasTokenBudget, hasCostCeiling, denyHostNative);
    const certifiedTrap = trapCode === 0 ? null : CERTIFIED_TRAPS[trapCode];
    return {
        flags,
        approvedModels,
        maxModelCalls: gov.maxModelCalls ?? -1,
        maxNewTokens: gov.maxNewTokens ?? -1,
        certifiedTrap,
    };
}
