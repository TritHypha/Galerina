export class ImmutableGraph {
    nodeMap;
    outEdgeMap;
    inEdgeMap;
    constructor(nodeMap, outEdgeMap, inEdgeMap) {
        this.nodeMap = nodeMap;
        this.outEdgeMap = outEdgeMap;
        this.inEdgeMap = inEdgeMap;
    }
    get nodeCount() {
        return this.nodeMap.size;
    }
    get edgeCount() {
        let count = 0;
        for (const edges of this.outEdgeMap.values()) {
            count += edges.length;
        }
        return count;
    }
    hasNode(id) {
        return this.nodeMap.has(id);
    }
    node(id) {
        return this.nodeMap.get(id);
    }
    nodes() {
        return [...this.nodeMap.values()];
    }
    outEdges(from) {
        return this.outEdgeMap.get(from) ?? [];
    }
    inEdges(to) {
        return this.inEdgeMap.get(to) ?? [];
    }
    edges() {
        const result = [];
        for (const edges of this.outEdgeMap.values()) {
            result.push(...edges);
        }
        return result;
    }
    toJSON() {
        return {
            schemaVersion: "fungi.graph.v1",
            nodes: [...this.nodeMap.values()].map(({ id, data }) => ({ id, data })),
            edges: this.edges().map(({ from, to, data }) => ({ from, to, data })),
        };
    }
}
