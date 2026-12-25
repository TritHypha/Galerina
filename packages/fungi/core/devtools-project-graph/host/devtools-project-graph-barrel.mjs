// =============================================================================
// fungi-graph — public API
//
// Named exports only. No default export.
// All types are re-exported for downstream TypeScript consumers.
// =============================================================================
export { FUNGI_PGRAPH_001, FUNGI_PGRAPH_002, FUNGI_PGRAPH_003, FUNGI_PGRAPH_004, FUNGI_PGRAPH_005, FUNGI_PGRAPH_DIAGNOSTICS, } from "./core/types.mjs";
export { GraphBuilder } from "./core/builder.mjs";
// ---------------------------------------------------------------------------
// Algorithms
// ---------------------------------------------------------------------------
export { bfsPath, bfsReachable } from "./algorithms/bfs.mjs";
export { dfsVisit, detectCycle } from "./algorithms/dfs.mjs";
export { topoSort } from "./algorithms/topo.mjs";
export { fixpoint, updateNode } from "./algorithms/fixpoint.mjs";
export { canReach, allReachable, canReachAll, reachableSubset } from "./algorithms/reach.mjs";
export { FUNGI_PGRAPH_010, FUNGI_PGRAPH_011, FUNGI_PGRAPH_012, FUNGI_PGRAPH_013, FUNGI_PGRAPH_EFFECT_DIAGNOSTICS, buildEffectGraph, propagateEffects, validateEffects, allEffectsFor, } from "./graphs/effect-graph.mjs";
export { FUNGI_PGRAPH_020, FUNGI_PGRAPH_021, FUNGI_PGRAPH_022, FUNGI_PGRAPH_023, FUNGI_PGRAPH_BOUNDARY_DIAGNOSTICS, buildBoundaryGraph, validateBoundaries, } from "./graphs/boundary-graph.mjs";
export { buildProjectGraph, queryGraph, explainNode, findPath, } from "./graphs/project-graph.mjs";
export { buildDependencyGraph, resolveDependencies, } from "./graphs/dependency-graph.mjs";
export { validateTransition, buildResourceLifecycleGraph, advanceState, } from "./graphs/resource-graph.mjs";
export { FUNGI_PGRAPH_030, buildCapabilityGraph, resolveCapabilities, validateCapabilities, } from "./graphs/capability-graph.mjs";
export { buildProofChain, buildProofChainFromBuffers, upgradeExecutionProofV1ToV2, validateProofChain, } from "./reporting/chain.mjs";
export { buildEventDAG, eventsInTrace, eventsByStatus, denialEvents, } from "./reporting/event-dag.mjs";
export { JsonlWriterError, serializeAuditEvent, createJsonlWriter, createInMemoryJsonlWriter, } from "./reporting/jsonl.mjs";
export { effectGraphToReport, boundaryGraphToReport, projectGraphToReport, eventDagToReport, proofChainToReport, } from "./reporting/builders.mjs";
// ---------------------------------------------------------------------------
// Reporting — Serializer
// ---------------------------------------------------------------------------
export { graphToJSON, graphFromJSON, graphToJSONString, graphToJSONPretty, } from "./reporting/serializer.mjs";
