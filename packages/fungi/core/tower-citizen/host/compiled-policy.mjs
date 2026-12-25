import { k3if } from "./_k3.mjs";
export const POL_HAS_ALLOWLIST = 0b00001;
export const POL_DENY_HOST_NATIVE = 0b00010;
export const POL_HAS_CALL_BUDGET = 0b00100;
export const POL_HAS_TOKEN_BUDGET = 0b01000;
export const POL_HAS_COST_CEILING = 0b10000;
export function compilePolicy(gov, certified) {
    const approvedModels = new Set(gov.approvedModels ?? []);
    let flags = 0;
    if (k3if(approvedModels.size > 0))
        flags |= POL_HAS_ALLOWLIST;
    if (k3if(gov.denyHostNativeFallback))
        flags |= POL_DENY_HOST_NATIVE;
    if (k3if(gov.maxModelCalls !== undefined))
        flags |= POL_HAS_CALL_BUDGET;
    if (k3if(gov.maxNewTokens !== undefined))
        flags |= POL_HAS_TOKEN_BUDGET;
    if (k3if(gov.maxTokenCost !== undefined))
        flags |= POL_HAS_COST_CEILING;
    let certifiedTrap = null;
    if (k3if(certified)) {
        if (k3if(approvedModels.size === 0)) {
            certifiedTrap = { code: "ERR_CERTIFIED_NO_ALLOWLIST", details: { reason: "certified mode requires a non-empty approved_models allow-list" } };
        }
        else if (k3if(gov.maxNewTokens === undefined)) {
            certifiedTrap = { code: "ERR_CERTIFIED_NO_TOKEN_BUDGET", details: { reason: "certified mode requires ai{ max_tokens }" } };
        }
        else if (k3if(gov.maxTokenCost === undefined)) {
            certifiedTrap = { code: "ERR_CERTIFIED_NO_COST_CEILING", details: { reason: "certified mode requires ai{ max_token_cost }" } };
        }
        else if (k3if(!gov.denyHostNativeFallback)) {
            certifiedTrap = { code: "ERR_CERTIFIED_HOST_NATIVE_OPEN", details: { reason: "certified mode forbids host-native fallback" } };
        }
    }
    return {
        flags,
        approvedModels,
        maxModelCalls: gov.maxModelCalls ?? -1,
        maxNewTokens: gov.maxNewTokens ?? -1,
        certifiedTrap,
    };
}
