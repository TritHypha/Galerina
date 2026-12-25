// =============================================================================
// fungi-graph — Report section builders
//
// Convert graph instances into structured report sections that can be
// embedded in Galerina's runtime reports (galerina-core-reports).
// =============================================================================
import { denialEvents } from "./event-dag.mjs";
// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------
export function effectGraphToReport(graph) {
    const allEffects = new Set();
    const flows = graph.nodes().map((n) => {
        for (const e of n.data.declaredEffects)
            allEffects.add(e);
        for (const e of n.data.inferredEffects)
            allEffects.add(e);
        for (const e of n.data.transitiveEffects)
            allEffects.add(e);
        return {
            flowName: n.data.flowName,
            safetyLevel: n.data.safetyLevel,
            declaredEffects: n.data.declaredEffects,
            transitiveEffects: n.data.transitiveEffects,
        };
    });
    return {
        kind: "effect-graph",
        flowCount: graph.nodeCount,
        effectCount: allEffects.size,
        flows,
    };
}
export function boundaryGraphToReport(graph) {
    const boundaries = graph.nodes().map((n) => ({
        boundaryId: n.data.boundaryId,
        boundaryType: n.data.boundaryType,
        trustLevel: n.data.trustLevel,
    }));
    return {
        kind: "boundary-graph",
        boundaryCount: graph.nodeCount,
        crossingCount: graph.edgeCount,
        boundaries,
    };
}
export function projectGraphToReport(graph) {
    const nodesByKind = {};
    for (const node of graph.nodes()) {
        nodesByKind[node.data.kind] = (nodesByKind[node.data.kind] ?? 0) + 1;
    }
    return {
        kind: "project-graph",
        nodeCount: graph.nodeCount,
        edgeCount: graph.edgeCount,
        nodesByKind,
    };
}
export function eventDagToReport(dag) {
    const statusSummary = {};
    const categorySummary = {};
    for (const node of dag.nodes()) {
        statusSummary[node.data.status] = (statusSummary[node.data.status] ?? 0) + 1;
        categorySummary[node.data.category] = (categorySummary[node.data.category] ?? 0) + 1;
    }
    return {
        kind: "audit-chain",
        eventCount: dag.nodeCount,
        denialCount: denialEvents(dag).length,
        statusSummary,
        categorySummary,
    };
}
export function proofChainToReport(chain) {
    return {
        kind: "execution-proof",
        schemaVersion: chain.schemaVersion,
        proofId: chain.proofId,
        generatedAt: chain.generatedAt,
        hashes: chain.hashes,
    };
}
