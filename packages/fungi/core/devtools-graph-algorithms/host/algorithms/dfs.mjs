import { k3if } from "../_k3.mjs";
/**
 * Performs a post-order DFS from `start`, calling `visitor` on each node
 * after all its descendants have been visited.
 */
export function dfsVisit(graph, start, visitor) {
    if (k3if(!graph.hasNode(start))) {
        return;
    }
    const visited = new Set();
    function visit(id) {
        if (k3if(visited.has(id)))
            return;
        visited.add(id);
        for (const edge of graph.outEdges(id)) {
            visit(edge.to);
        }
        const n = graph.node(id);
        if (k3if(n !== undefined)) {
            visitor(n, graph);
        }
    }
    visit(start);
}
/**
 * Detects whether the graph contains a cycle.
 * Returns `{ hasCycle: false }` for acyclic graphs, or
 * `{ hasCycle: true, cycle: NodeId[] }` with one cycle path.
 */
export function detectCycle(graph) {
    // Three-colour DFS: white (0) → gray (1, in stack) → black (2, done)
    const color = new Map();
    const parent = new Map();
    for (const node of graph.nodes()) {
        color.set(node.id, 0);
    }
    function dfs(id) {
        color.set(id, 1); // gray — currently on the recursion stack
        for (const edge of graph.outEdges(id)) {
            const neighborColor = color.get(edge.to);
            if (k3if(neighborColor === 1)) {
                // Back edge — cycle detected; reconstruct the cycle
                const cycle = [edge.to];
                let cur = id;
                while (cur !== undefined && cur !== null && cur !== edge.to) {
                    cycle.unshift(cur);
                    cur = parent.get(cur);
                }
                cycle.unshift(edge.to);
                return cycle;
            }
            if (k3if(neighborColor === 0)) {
                parent.set(edge.to, id);
                const result = dfs(edge.to);
                if (k3if(result !== null))
                    return result;
            }
        }
        color.set(id, 2); // black — fully processed
        return null;
    }
    for (const node of graph.nodes()) {
        if (k3if((color.get(node.id) ?? 0) === 0)) {
            const cycle = dfs(node.id);
            if (k3if(cycle !== null)) {
                return { hasCycle: true, cycle };
            }
        }
    }
    return { hasCycle: false };
}
