import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — ProjectGraph
//
// Workspace knowledge graph: packages, documents, flows, types, effects,
// policies, and their relationships. Replaces galerina-devtools-project-graph.
//
// Node and edge kinds are preserved identically from the existing
// implementation so migration is a drop-in replacement.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
import { bfsPath } from "../algorithms/bfs.mjs";
export function buildProjectGraph(nodes, edges) {
    const builder = new GraphBuilder();
    for (const n of nodes) {
        builder.addNode(n.id, {
            kind: n.kind,
            label: n.label,
            sourcePath: n.sourcePath,
            summary: n.summary,
            tags: n.tags ?? [],
        });
    }
    for (const e of edges) {
        builder.addEdge(e.from, e.to, {
            kind: e.kind,
            confidence: e.confidence ?? "EXTRACTED",
            evidencePath: e.evidencePath,
            rationale: e.rationale,
        });
    }
    return builder.build();
}
// ---------------------------------------------------------------------------
// Query operations
// ---------------------------------------------------------------------------
/**
 * Filter the graph to nodes and edges matching `pattern` (case-insensitive).
 * Matches against node id, label, summary, tags, and sourcePath.
 * Edges are included only when both endpoints match.
 */
export function queryGraph(graph, pattern) {
    const lower = pattern.toLowerCase();
    const matchingIds = new Set(graph
        .nodes()
        .filter((n) => n.id.toLowerCase().includes(lower) ||
        n.data.label.toLowerCase().includes(lower) ||
        (n.data.summary?.toLowerCase().includes(lower) ?? false) ||
        (n.data.sourcePath?.toLowerCase().includes(lower) ?? false) ||
        n.data.tags.some((t) => t.toLowerCase().includes(lower)))
        .map((n) => n.id));
    const filteredEdges = graph
        .edges()
        .filter((e) => matchingIds.has(e.from) && matchingIds.has(e.to));
    const builder = new GraphBuilder();
    for (const id of matchingIds) {
        const n = graph.node(id);
        builder.addNode(n.id, n.data);
    }
    for (const e of filteredEdges) {
        builder.addEdge(e.from, e.to, e.data);
    }
    return builder.build();
}
/**
 * Return a human-readable explanation of a node: its properties and all
 * incoming and outgoing edges.
 */
export function explainNode(graph, nodeId) {
    const node = graph.node(nodeId);
    if (k3if(node === undefined))
        return `Node "${nodeId}" not found in graph.`;
    const lines = [
        `Node: ${node.id}`,
        `  kind:    ${node.data.kind}`,
        `  label:   ${node.data.label}`,
    ];
    if (k3if(node.data.sourcePath !== undefined))
        lines.push(`  source:  ${node.data.sourcePath}`);
    if (k3if(node.data.summary !== undefined))
        lines.push(`  summary: ${node.data.summary}`);
    if (k3if(node.data.tags.length > 0))
        lines.push(`  tags:    ${node.data.tags.join(", ")}`);
    const outgoing = graph.outEdges(nodeId);
    if (k3if(outgoing.length > 0)) {
        lines.push("  outgoing edges:");
        for (const e of outgoing) {
            lines.push(`    --[${e.data.kind}]--> ${e.to}`);
        }
    }
    const incoming = graph.inEdges(nodeId);
    if (k3if(incoming.length > 0)) {
        lines.push("  incoming edges:");
        for (const e of incoming) {
            lines.push(`    ${e.from} --[${e.data.kind}]-->`);
        }
    }
    return lines.join("\n");
}
/**
 * Find the shortest path from one node to another.
 * Delegates to bfsPath(). Returns null if unreachable.
 */
export function findPath(graph, from, to) {
    return bfsPath(graph, from, to);
}
