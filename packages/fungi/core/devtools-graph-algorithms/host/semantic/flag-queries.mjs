import {
    b,
    createOrderedMap,
    flagPolicy,
    flagsContainAll,
    flagsIntersect,
    flowName,
    isFlowNode,
    publicMap,
    readinessOf,
} from "../_k3.mjs";

// =============================================================================
// Galerina Phase 18-23 — Flag-Aware Query Functions
// =============================================================================

// ---------------------------------------------------------------------------
// Bitmask constants
// ---------------------------------------------------------------------------

/** NodeFlags — mirrors parser.ts */
export const NodeFlagQuery = {
    HasContract: 1 << 0,
    HasEffects: 1 << 1,
    HasCompute: 1 << 2,
    TensorCandidate: 1 << 3,
    ReadonlyInputs: 1 << 4,
    IsPure: 1 << 5,
    IsSecure: 1 << 6,
    HasPrivacy: 1 << 7,
};

/** GovernanceFlags — mirrors type-registry.ts */
export const GovernanceFlagQuery = {
    RequiresAudit: 1 << 0,
    DenyRemote: 1 << 1,
    ContainsPII: 1 << 2,
    AllowsNetwork: 1 << 3,
    RequiresActor: 1 << 4,
    ProductionStrict: 1 << 5,
    RequiresIntent: 1 << 6,
    HasPolicy: 1 << 7,
};

/** EffectFlags — mirrors type-registry.ts */
export const EffectFlagQuery = {
    DatabaseRead: 1 << 0,
    DatabaseWrite: 1 << 1,
    NetworkOutbound: 1 << 2,
    AuditWrite: 1 << 3,
    AiInference: 1 << 4,
    SecretAccess: 1 << 9, // secret.access / secret.read
    ProcessSpawn: 1 << 14, // process.spawn
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function flowNodes(graph) {
    return graph.nodes.filter((n) => isFlowNode(n.kind));
}

// ---------------------------------------------------------------------------
// Query functions
// ---------------------------------------------------------------------------

export function findFlowsByNodeFlags(graph, nodeFlagsByFlow, requiredFlags) {
    return flowNodes(graph).filter((node) => {
        const flags = nodeFlagsByFlow.get(flowName(node.id)) ?? 0;
        return flagsContainAll(flags, requiredFlags);
    });
}

export function findFlowsByGovernanceFlags(graph, governanceFlagsByFlow, requiredFlags) {
    return flowNodes(graph).filter((node) => {
        const flags = governanceFlagsByFlow.get(flowName(node.id)) ?? 0;
        return flagsContainAll(flags, requiredFlags);
    });
}

export function findFlowsByEffectFlags(graph, effectFlagsByFlow, requiredFlags) {
    return flowNodes(graph).filter((node) => {
        const flags = effectFlagsByFlow.get(node.id) ?? 0;
        return flagsContainAll(flags, requiredFlags);
    });
}

/** NativeCapabilityId — mirrors type-registry.ts */
export const NativeCapabilityQuery = {
    NpuInference: "host.npu.inference",
    GpuCompute: "host.gpu.compute",
    GpuMatmul: "host.gpu.matmul",
    ApuSharedMemory: "host.apu.shared_memory",
    WasmSimd: "host.wasm.simd",
    PhotonicBridge: "host.photonic.bridge",
};

export function findFlowsByNativeCapability(graph, capabilityUsageByFlow, requiredCapability) {
    return flowNodes(graph).filter((node) => {
        const caps = capabilityUsageByFlow.get(flowName(node.id));
        const present = caps !== undefined;
        const includes = present && caps.includes(requiredCapability);
        return flagPolicy.nativeCapabilityMatchK3(b(present), b(includes)) === 1;
    });
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export function getGraphFlagSummary(graph, nodeFlagsByFlow, governanceFlagsByFlow) {
    const flows = flowNodes(graph);
    let pureFlows = 0;
    let secureFlows = 0;
    let tensorCandidates = 0;
    let requiresAudit = 0;
    let containsPII = 0;
    let allowsNetwork = 0;
    let denyRemote = 0;
    for (const node of flows) {
        const name = flowName(node.id);
        const nf = nodeFlagsByFlow.get(name) ?? 0;
        const gf = governanceFlagsByFlow.get(name) ?? 0;
        if (flagsIntersect(nf, NodeFlagQuery.IsPure))
            pureFlows++;
        if (flagsIntersect(nf, NodeFlagQuery.IsSecure))
            secureFlows++;
        if (flagsIntersect(nf, NodeFlagQuery.TensorCandidate))
            tensorCandidates++;
        if (flagsIntersect(gf, GovernanceFlagQuery.RequiresAudit))
            requiresAudit++;
        if (flagsIntersect(gf, GovernanceFlagQuery.ContainsPII))
            containsPII++;
        if (flagsIntersect(gf, GovernanceFlagQuery.AllowsNetwork))
            allowsNetwork++;
        if (flagsIntersect(gf, GovernanceFlagQuery.DenyRemote))
            denyRemote++;
    }
    return {
        totalFlows: flows.length,
        pureFlows,
        secureFlows,
        tensorCandidates,
        requiresAudit,
        containsPII,
        allowsNetwork,
        denyRemote,
    };
}

// ---------------------------------------------------------------------------
// Anti-abuse query functions
// ---------------------------------------------------------------------------

export function findFlowsWithNetworkPolicy(graph, effectFlagsByFlow) {
    return flowNodes(graph).filter((node) => {
        const flags = effectFlagsByFlow.get(node.id) ?? 0;
        return flagsIntersect(flags, EffectFlagQuery.NetworkOutbound);
    });
}

export function findFlowsWithProcessSpawn(graph, effectFlagsByFlow) {
    return flowNodes(graph).filter((node) => {
        const flags = effectFlagsByFlow.get(node.id) ?? 0;
        return flagsIntersect(flags, EffectFlagQuery.ProcessSpawn);
    });
}

export function findFlowsWithSecretAccess(graph, effectFlagsByFlow) {
    return flowNodes(graph).filter((node) => {
        const flags = effectFlagsByFlow.get(node.id) ?? 0;
        return flagsIntersect(flags, EffectFlagQuery.SecretAccess);
    });
}

// ---------------------------------------------------------------------------
// Phase 24-29 — Performance & ExecutionGraph readiness queries
// ---------------------------------------------------------------------------

export function getPerformanceSummary(graph, nodeFlagsByFlow, governanceFlagsByFlow, cacheStats) {
    const flows = flowNodes(graph);
    let pureFlows = 0;
    let hotDispatchable = 0;
    let tensorWithoutCompute = 0;
    for (const node of flows) {
        const name = flowName(node.id);
        const nf = nodeFlagsByFlow.get(name) ?? 0;
        const isPure = flagsIntersect(nf, NodeFlagQuery.IsPure);
        const effectFree = !flagsIntersect(nf, NodeFlagQuery.HasEffects);
        const hasCompute = flagsIntersect(nf, NodeFlagQuery.HasCompute);
        const isTensor = flagsIntersect(nf, NodeFlagQuery.TensorCandidate);
        if (isPure)
            pureFlows++;
        if (flagPolicy.hotDispatchableK3(b(isPure), b(effectFree), b(hasCompute)) === 1)
            hotDispatchable++;
        if (flagPolicy.tensorWithoutComputeK3(b(isTensor), b(hasCompute)) === 1)
            tensorWithoutCompute++;
    }
    const cachedFlows = cacheStats?.size ?? 0;
    const totalRequests = (cacheStats?.hits ?? 0) + (cacheStats?.misses ?? 0);
    const cacheHitRate = totalRequests > 0 ? (cacheStats.hits / totalRequests) : 0;
    const optimisationOpportunities = [];
    // Pure flows that are not yet in the cache
    const uncachedPure = pureFlows - cachedFlows;
    if (flagPolicy.positiveCountK3(b(uncachedPure > 0)) === 1) {
        const suffix = flagPolicy.pluralSuffixK3(b(uncachedPure !== 1)) === 1 ? "s" : "";
        optimisationOpportunities.push(`${uncachedPure} pure flow${suffix} could benefit from memoization`);
    }
    if (flagPolicy.positiveCountK3(b(tensorWithoutCompute > 0)) === 1) {
        const suffix = flagPolicy.pluralSuffixK3(b(tensorWithoutCompute !== 1)) === 1 ? "s" : "";
        optimisationOpportunities.push(`${tensorWithoutCompute} flow${suffix} have TensorCandidate flag but no compute block declared`);
    }
    if (flagPolicy.lowCacheHitRateK3(b(cacheStats !== undefined), b(cacheHitRate < 0.5), b(totalRequests > 0)) === 1) {
        optimisationOpportunities.push("Cache hit rate is below 50% — consider using pureFastPath");
    }
    return {
        totalFlows: flows.length,
        pureFlows,
        cachedFlows,
        cacheHitRate,
        hotDispatchable,
        optimisationOpportunities,
    };
}

export function getGraphReadiness(graph, nodeFlagsByFlow) {
    const result = createOrderedMap();
    for (const node of flowNodes(graph)) {
        const name = flowName(node.id);
        const nf = nodeFlagsByFlow.get(name) ?? 0;
        const isPure = flagsIntersect(nf, NodeFlagQuery.IsPure);
        const hasEffects = flagsIntersect(nf, NodeFlagQuery.HasEffects);
        result.set(name, readinessOf(isPure, hasEffects));
    }
    return publicMap(result.entryList());
}

export function getAntiAbuseReport(graph, effectFlagsByFlow, governanceFlagsByFlow) {
    const flows = flowNodes(graph);
    let networkFlows = 0;
    let auditedFlows = 0;
    let unauditedNetworkFlows = 0;
    let processSpawnFlows = 0;
    let piiFlows = 0;
    for (const node of flows) {
        const ef = effectFlagsByFlow.get(node.id) ?? 0;
        const gf = governanceFlagsByFlow.get(flowName(node.id)) ?? 0;
        const hasNetwork = flagsIntersect(ef, EffectFlagQuery.NetworkOutbound);
        const hasAudit = flagsIntersect(ef, EffectFlagQuery.AuditWrite);
        if (hasNetwork)
            networkFlows++;
        if (hasAudit)
            auditedFlows++;
        if (flagPolicy.unauditedNetworkK3(b(hasNetwork), b(hasAudit)) === 1)
            unauditedNetworkFlows++;
        if (flagsIntersect(ef, EffectFlagQuery.ProcessSpawn))
            processSpawnFlows++;
        if (flagsIntersect(gf, GovernanceFlagQuery.ContainsPII))
            piiFlows++;
    }
    return { networkFlows, auditedFlows, unauditedNetworkFlows, processSpawnFlows, piiFlows };
}
