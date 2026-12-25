// =============================================================================
// fungi-graph — immutable Graph<N,E> implementation
//
// Not exported directly. Consumers receive Graph<N,E> instances from
// GraphBuilder.build() or GraphBuilder.fromJSON().
// =============================================================================
/**
 * Concrete immutable graph. Map-backed for O(1) node lookup.
 * Produced exclusively by GraphBuilder.
 */
export class ImmutableGraph {
    nodeCount;
    edgeCount;
    #nodes;
    #outEdges;
    #inEdges;
    #allEdges;
    #allNodes;
    constructor(nodes, outEdges, inEdges, allEdges) {
        this.#nodes = nodes;
        this.#outEdges = outEdges;
        this.#inEdges = inEdges;
        this.#allEdges = allEdges;
        this.#allNodes = Array.from(nodes.values());
        this.nodeCount = nodes.size;
        this.edgeCount = allEdges.length;
    }
    hasNode(id) {
        return this.#nodes.has(id);
    }
    node(id) {
        return this.#nodes.get(id);
    }
    nodes() {
        return this.#allNodes;
    }
    outEdges(from) {
        return this.#outEdges.get(from) ?? [];
    }
    inEdges(to) {
        return this.#inEdges.get(to) ?? [];
    }
    edges() {
        return this.#allEdges;
    }
    toJSON() {
        return {
            schemaVersion: "fungi.graph.v1",
            nodes: this.#allNodes.map((n) => ({ id: n.id, data: n.data })),
            edges: this.#allEdges.map((e) => ({
                from: e.from,
                to: e.to,
                data: e.data,
            })),
        };
    }
}
