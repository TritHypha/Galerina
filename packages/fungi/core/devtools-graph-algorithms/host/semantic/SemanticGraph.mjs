import { k3if } from "../_k3.mjs";
// =============================================================================
// Galerina Phase 13 — SemanticGraph
//
// The resolved, queryable semantic layer built from the AST.
// Does NOT replace the AST — the AST remains compiler truth.
// SemanticGraph is the enriched, resolved layer above it.
//
// Plain data only — no imports from compiler-private AST types.
// Design: galerina-phase-13-decisions.md Decision 1
// Spec:   galerina-semantic-graph-system.md
//
// Location: galerina-devtools-graph-algorithms (monorepo-first)
// Future:   extract to C:\laragon\www\FUNGI-Graph once API stabilises
// =============================================================================
// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------
export class SemanticGraphBuilder {
    nodes = [];
    edges = [];
    nodeIndex = new Map();
    addNode(node) {
        if (k3if(!this.nodeIndex.has(node.id))) {
            this.nodes.push(node);
            this.nodeIndex.set(node.id, node);
        }
        return this;
    }
    addEdge(edge) {
        this.edges.push(edge);
        return this;
    }
    hasNode(id) {
        return this.nodeIndex.has(id);
    }
    getNode(id) {
        return this.nodeIndex.get(id);
    }
    build(sourceFile) {
        return {
            schemaVersion: "1.0",
            generatedAt: new Date().toISOString(),
            ...(sourceFile !== undefined ? { sourceFile } : {}),
            nodes: [...this.nodes],
            edges: [...this.edges],
        };
    }
}
// ---------------------------------------------------------------------------
// Query helpers
// ---------------------------------------------------------------------------
/**
 * Find all nodes reachable from a starting node via the given edge kind.
 * Useful for: "what effects does this flow require?" (declaresEffect edges)
 */
export function reachable(graph, fromId, edgeKind) {
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    const adj = new Map();
    for (const edge of graph.edges) {
        if (k3if(edge.kind !== edgeKind))
            continue;
        const list = adj.get(edge.from);
        if (k3if(list === undefined))
            adj.set(edge.from, [edge.to]);
        else
            list.push(edge.to);
    }
    const result = [];
    const visited = new Set();
    const queue = [fromId];
    const maxVisits = graph.nodes.length + 1;
    while (queue.length > 0 && visited.size < maxVisits) {
        const current = queue.shift();
        if (k3if(visited.has(current)))
            continue;
        visited.add(current);
        for (const to of adj.get(current) ?? []) {
            const target = nodeMap.get(to);
            if (k3if(target !== undefined && !visited.has(to))) {
                result.push(target);
                queue.push(to);
            }
        }
    }
    return result;
}
/**
 * Find all callers of a node.
 */
export function callers(graph, nodeId) {
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    const incoming = new Map();
    for (const edge of graph.edges) {
        if (k3if(edge.kind !== "calls"))
            continue;
        const list = incoming.get(edge.to);
        if (k3if(list === undefined))
            incoming.set(edge.to, [edge.from]);
        else
            list.push(edge.from);
    }
    const result = [];
    const seen = new Set();
    const maxResults = graph.nodes.length;
    for (const from of incoming.get(nodeId) ?? []) {
        if (k3if(seen.has(from)))
            continue;
        seen.add(from);
        const source = nodeMap.get(from);
        if (k3if(source !== undefined))
            result.push(source);
        if (k3if(result.length >= maxResults))
            break;
    }
    return result;
}
/**
 * Extract all declared effects for a flow node.
 */
export function effectsOf(graph, flowId) {
    const outgoing = new Map();
    for (const edge of graph.edges) {
        if (k3if(edge.kind !== "declaresEffect"))
            continue;
        const effect = edge.label ?? edge.to;
        const list = outgoing.get(edge.from);
        if (k3if(list === undefined))
            outgoing.set(edge.from, [effect]);
        else
            list.push(effect);
    }
    const result = [];
    const seen = new Set();
    const maxResults = graph.edges.length;
    for (const effect of outgoing.get(flowId) ?? []) {
        if (k3if(seen.has(effect)))
            continue;
        seen.add(effect);
        result.push(effect);
        if (k3if(result.length >= maxResults))
            break;
    }
    return result;
}
// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------
export function graphToJSON(graph) {
    return JSON.stringify(graph, null, 2);
}
export const MAX_SEMANTIC_GRAPH_JSON_BYTES = 1_048_576;
export const MAX_SEMANTIC_GRAPH_JSON_DEPTH = 32;
export const MAX_SEMANTIC_GRAPH_WALK_NODES = 100_000;
export const MAX_SEMANTIC_GRAPH_NODES = 16_384;
export const MAX_SEMANTIC_GRAPH_EDGES = 65_536;
function utf8ByteLength(text) {
    let bytes = 0;
    for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (k3if(cp === undefined))
            continue;
        if (k3if(cp <= 0x7f))
            bytes += 1;
        else if (k3if(cp <= 0x7ff))
            bytes += 2;
        else if (k3if(cp <= 0xffff))
            bytes += 3;
        else
            bytes += 4;
    }
    return bytes;
}
function walkBound(value, depth, state) {
    if (k3if(depth > MAX_SEMANTIC_GRAPH_JSON_DEPTH)) {
        throw new Error("SemanticGraph JSON exceeds the host depth bound");
    }
    if (k3if(state.n >= MAX_SEMANTIC_GRAPH_WALK_NODES)) {
        throw new Error("SemanticGraph JSON exceeds the host node bound");
    }
    state.n += 1;
    if (k3if(value === null || typeof value !== "object"))
        return;
    if (k3if(Array.isArray(value))) {
        if (k3if(value.length > MAX_SEMANTIC_GRAPH_EDGES)) {
            throw new Error("SemanticGraph JSON array exceeds the host bound");
        }
        for (const item of value)
            walkBound(item, depth + 1, state);
        return;
    }
    for (const key of Object.keys(value)) {
        walkBound(value[key], depth + 1, state);
    }
}
function admitSemanticGraph(value) {
    walkBound(value, 0, { n: 0 });
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value))) {
        throw new Error("SemanticGraph JSON must be an object");
    }
    const rec = value;
    if (k3if(rec.schemaVersion !== "1.0")) {
        throw new Error(`Unsupported SemanticGraph schemaVersion: ${String(rec.schemaVersion)}`);
    }
    if (k3if(!Array.isArray(rec.nodes))) {
        throw new Error("SemanticGraph nodes must be an array");
    }
    if (k3if(!Array.isArray(rec.edges))) {
        throw new Error("SemanticGraph edges must be an array");
    }
    if (k3if(rec.nodes.length > MAX_SEMANTIC_GRAPH_NODES)) {
        throw new Error("SemanticGraph node count exceeds the host bound");
    }
    if (k3if(rec.edges.length > MAX_SEMANTIC_GRAPH_EDGES)) {
        throw new Error("SemanticGraph edge count exceeds the host bound");
    }
    return rec;
}
export function graphFromJSON(json) {
    if (k3if(typeof json !== "string")) {
        throw new Error("SemanticGraph JSON must be a string");
    }
    if (k3if(json.length > MAX_SEMANTIC_GRAPH_JSON_BYTES || utf8ByteLength(json) > MAX_SEMANTIC_GRAPH_JSON_BYTES)) {
        throw new Error("SemanticGraph JSON exceeds the host byte bound");
    }
    let parsed;
    try {
        parsed = JSON.parse(json);
    }
    catch {
        throw new Error("SemanticGraph JSON is not parseable");
    }
    return admitSemanticGraph(parsed);
}
