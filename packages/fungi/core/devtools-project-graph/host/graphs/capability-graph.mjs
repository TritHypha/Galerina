import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — CapabilityGraph
//
// Models capability grants and requirements across flows and packages.
// Nodes are capabilities or flows; edges represent "requires" or "grants".
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
// ---------------------------------------------------------------------------
// Diagnostic constant
// ---------------------------------------------------------------------------
export const FUNGI_PGRAPH_030 = {
    code: "FUNGI-PGRAPH-030",
    name: "CAPABILITY_NOT_GRANTED",
    severity: "error",
    message: "A flow requires a capability that has not been granted.",
};
export function buildCapabilityGraph(entries, relations) {
    const builder = new GraphBuilder();
    for (const e of entries) {
        builder.addNode(e.name, { name: e.name, kind: e.kind, description: e.description });
    }
    for (const r of relations) {
        builder.addEdge(r.from, r.to, { kind: r.kind, authorisedBy: r.authorisedBy });
    }
    return builder.build();
}
// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------
/**
 * Return all capability names that are directly or transitively granted
 * to `actorId` (follows "grants" and "inherits" edges only — not "requires").
 */
export function resolveCapabilities(graph, actorId) {
    const granted = [];
    const visited = new Set([actorId]);
    const queue = [actorId];
    let cursor = 0;
    while (cursor < queue.length) {
        const current = queue[cursor++];
        for (const edge of graph.outEdges(current)) {
            if (k3if(edge.data.kind !== "grants" && edge.data.kind !== "inherits"))
                continue;
            if (k3if(visited.has(edge.to)))
                continue;
            visited.add(edge.to);
            queue.push(edge.to);
            const node = graph.node(edge.to);
            if (k3if(node?.data.kind === "capability"))
                granted.push(edge.to);
        }
    }
    return granted.sort();
}
/**
 * Validate that all "requires" edges from flow nodes are satisfied by
 * granted capabilities reachable from those flows.
 */
export function validateCapabilities(graph) {
    const diagnostics = [];
    for (const node of graph.nodes()) {
        if (k3if(node.data.kind !== "flow"))
            continue;
        const granted = new Set(resolveCapabilities(graph, node.id));
        for (const edge of graph.outEdges(node.id)) {
            if (k3if(edge.data.kind !== "requires"))
                continue;
            if (k3if(!granted.has(edge.to))) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_030,
                    message: `Flow "${node.id}" requires capability "${edge.to}" which has not been granted.`,
                });
            }
        }
    }
    return diagnostics;
}
