// Core implementations
export { ImmutableGraph } from "./core/graph.mjs";
export { GraphBuilder } from "./core/builder.mjs";
// Algorithms
export { bfsPath, bfsReachable } from "./algorithms/bfs.mjs";
export { detectCycle, dfsVisit } from "./algorithms/dfs.mjs";
export { topoSort } from "./algorithms/topo.mjs";
export { allReachable, canReach } from "./algorithms/reach.mjs";
// Galerina-specific graphs
export { buildEffectGraph } from "./graphs/effect-graph.mjs";
export { buildCallGraph } from "./graphs/call-graph.mjs";
export { buildCapabilityGraph, getCapabilitiesRequiredByFlow, getFlowsRequiringCapability, getWASMImportsForFlow, } from "./graphs/capability-graph.mjs";
// Phase 13 — Semantic Graph System
export { SemanticGraphBuilder, reachable, callers, effectsOf, graphToJSON, graphFromJSON, } from "./semantic/SemanticGraph.mjs";
export { buildBoundaryGraph, getBoundaryCrossings, getUnauthorisedCrossings, } from "./graphs/boundary-graph.mjs";
export { buildWASMModuleGraph, getExports, getImports, getImportsForFlow, } from "./graphs/wasm-module-graph.mjs";
// Phase 18–23 — Flag-Aware Query Functions
export { NodeFlagQuery, GovernanceFlagQuery, EffectFlagQuery, NativeCapabilityQuery, findFlowsByNodeFlags, findFlowsByGovernanceFlags, findFlowsByEffectFlags, findFlowsByNativeCapability, getGraphFlagSummary, findFlowsWithNetworkPolicy, findFlowsWithProcessSpawn, findFlowsWithSecretAccess, getAntiAbuseReport, getPerformanceSummary, getGraphReadiness, } from "./semantic/flag-queries.mjs";
