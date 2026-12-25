import {
    b,
    createOrderedMap,
    createOrderedSet,
    isSafeI64,
    k3if,
    semanticPolicy,
    stringsEqualK3,
    toI64,
} from "../_k3.mjs";

// =============================================================================
// Galerina Phase 13 — SemanticGraph
// =============================================================================

export class SemanticGraphBuilder {
    nodes = [];
    edges = [];
    nodeIndex = createOrderedMap();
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
 */
export function reachable(graph, fromId, edgeKind) {
    const nodeMap = createOrderedMap(graph.nodes.map((n) => [n.id, n]));
    const adj = createOrderedMap();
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
    const visited = createOrderedSet();
    const queue = [fromId];
    const maxVisits = graph.nodes.length + 1;
    while (semanticPolicy.walkContinuesK3(b(queue.length > 0), b(visited.size < maxVisits)) === 1) {
        const current = queue.shift();
        if (k3if(visited.has(current)))
            continue;
        visited.add(current);
        for (const to of adj.get(current) ?? []) {
            const target = nodeMap.get(to);
            if (semanticPolicy.neighbourAdmitK3(b(target !== undefined), b(visited.has(to))) === 1) {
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
    const nodeMap = createOrderedMap(graph.nodes.map((n) => [n.id, n]));
    const incoming = createOrderedMap();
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
    const seen = createOrderedSet();
    const maxResults = graph.nodes.length;
    for (const from of incoming.get(nodeId) ?? []) {
        if (k3if(seen.has(from)))
            continue;
        seen.add(from);
        const source = nodeMap.get(from);
        if (k3if(source !== undefined))
            result.push(source);
        if (semanticPolicy.reachesBoundK3(b(isSafeI64(result.length)), toI64(result.length), BigInt(maxResults)) === 1)
            break;
    }
    return result;
}

/**
 * Extract all declared effects for a flow node.
 */
export function effectsOf(graph, flowId) {
    const outgoing = createOrderedMap();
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
    const seen = createOrderedSet();
    const maxResults = graph.edges.length;
    for (const effect of outgoing.get(flowId) ?? []) {
        if (k3if(seen.has(effect)))
            continue;
        seen.add(effect);
        result.push(effect);
        if (semanticPolicy.reachesBoundK3(b(isSafeI64(result.length)), toI64(result.length), BigInt(maxResults)) === 1)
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

const CAP_JSON_BYTES = BigInt(MAX_SEMANTIC_GRAPH_JSON_BYTES);
const CAP_JSON_DEPTH = BigInt(MAX_SEMANTIC_GRAPH_JSON_DEPTH);
const CAP_WALK_NODES = BigInt(MAX_SEMANTIC_GRAPH_WALK_NODES);
const CAP_NODES = BigInt(MAX_SEMANTIC_GRAPH_NODES);
const CAP_EDGES = BigInt(MAX_SEMANTIC_GRAPH_EDGES);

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
    if (semanticPolicy.exceedsBoundK3(b(isSafeI64(depth)), toI64(depth), CAP_JSON_DEPTH) === 1) {
        throw new Error("SemanticGraph JSON exceeds the host depth bound");
    }
    if (semanticPolicy.reachesBoundK3(b(isSafeI64(state.n)), toI64(state.n), CAP_WALK_NODES) === 1) {
        throw new Error("SemanticGraph JSON exceeds the host node bound");
    }
    state.n += 1;
    if (k3if(value === null || typeof value !== "object"))
        return;
    if (k3if(Array.isArray(value))) {
        if (semanticPolicy.exceedsBoundK3(b(isSafeI64(value.length)), toI64(value.length), CAP_EDGES) === 1) {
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
    if (semanticPolicy.jsonObjectShapeK3(b(value === null), b(typeof value === "object"), b(Array.isArray(value))) !== 1) {
        throw new Error("SemanticGraph JSON must be an object");
    }
    const rec = value;
    const verIsStr = typeof rec.schemaVersion === "string";
    const verEq = verIsStr && stringsEqualK3(rec.schemaVersion, "1.0") === 1;
    if (semanticPolicy.schemaVersionSupportedK3(b(verIsStr), b(verEq)) !== 1) {
        throw new Error(`Unsupported SemanticGraph schemaVersion: ${String(rec.schemaVersion)}`);
    }
    if (k3if(!Array.isArray(rec.nodes))) {
        throw new Error("SemanticGraph nodes must be an array");
    }
    if (k3if(!Array.isArray(rec.edges))) {
        throw new Error("SemanticGraph edges must be an array");
    }
    if (semanticPolicy.exceedsBoundK3(b(isSafeI64(rec.nodes.length)), toI64(rec.nodes.length), CAP_NODES) === 1) {
        throw new Error("SemanticGraph node count exceeds the host bound");
    }
    if (semanticPolicy.exceedsBoundK3(b(isSafeI64(rec.edges.length)), toI64(rec.edges.length), CAP_EDGES) === 1) {
        throw new Error("SemanticGraph edge count exceeds the host bound");
    }
    return rec;
}

export function graphFromJSON(json) {
    if (k3if(typeof json !== "string")) {
        throw new Error("SemanticGraph JSON must be a string");
    }
    if (semanticPolicy.exceedsBoundK3(b(isSafeI64(json.length)), toI64(json.length), CAP_JSON_BYTES) === 1) {
        throw new Error("SemanticGraph JSON exceeds the host byte bound");
    }
    const byteLen = utf8ByteLength(json);
    if (semanticPolicy.jsonByteBoundExceededK3(b(isSafeI64(json.length)), toI64(json.length), b(isSafeI64(byteLen)), toI64(byteLen), CAP_JSON_BYTES) === 1) {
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
