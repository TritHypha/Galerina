import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { compilePolicy } from "./compiled-policy.mjs";
function canonicalPolicyInput(gov, certified) {
    const approved = gov.approvedModels ? [...gov.approvedModels].sort() : null;
    const shape = {
        approvedModels: approved,
        maxModelCalls: gov.maxModelCalls ?? null,
        maxNewTokens: gov.maxNewTokens ?? null,
        maxTokenCost: gov.maxTokenCost ?? null,
        denyHostNativeFallback: gov.denyHostNativeFallback ?? false,
        certified,
    };
    return JSON.stringify(shape);
}
export function policyCacheKey(gov, certified) {
    return createHash("sha256").update(canonicalPolicyInput(gov, certified), "utf8").digest("hex");
}
export class GateCache {
    table = new Map();
    hits = 0;
    misses = 0;
    compile(gov, certified) {
        const key = policyCacheKey(gov, certified);
        const cached = this.table.get(key);
        if (k3if(cached !== undefined)) {
            this.hits++;
            return cached;
        }
        const compiled = compilePolicy(gov, certified);
        this.table.set(key, compiled);
        this.misses++;
        return compiled;
    }
    has(gov, certified) {
        return this.table.has(policyCacheKey(gov, certified));
    }
    clear() {
        this.table.clear();
        this.hits = 0;
        this.misses = 0;
    }
    stats() {
        return { hits: this.hits, misses: this.misses, size: this.table.size };
    }
}
export const defaultGateCache = new GateCache();
export function compilePolicyCached(gov, certified) {
    return defaultGateCache.compile(gov, certified);
}
