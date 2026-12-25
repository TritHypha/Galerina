import { b, createOrderedMap, createOrderedSet, k3if, traversalPolicy } from "../_k3.mjs";

/**
 * Performs a post-order DFS from `start`, calling `visitor` on each node
 * after all its descendants have been visited.
 */
export function dfsVisit(graph, start, visitor) {
    if (traversalPolicy.pathEndpointsPresentK3(b(graph.hasNode(start)), 1) !== 1) {
        return;
    }
    const visited = createOrderedSet();
    function visit(id) {
        if (traversalPolicy.unvisitedK3(b(visited.has(id))) !== 1)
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

function encodeColorState(colorValue) {
    if (colorValue === 0) return 1;
    if (colorValue === 1) return 2;
    if (colorValue === 2) return 3;
    if (colorValue === undefined) return 0;
    return 4;
}

/**
 * Detects whether the graph contains a cycle.
 * Returns `{ hasCycle: false }` for acyclic graphs, or
 * `{ hasCycle: true, cycle: NodeId[] }` with one cycle path.
 */
export function detectCycle(graph) {
    // Three-colour DFS: white (0) -> gray (1, in stack) -> black (2, done)
    const color = createOrderedMap();
    const parent = createOrderedMap();
    for (const node of graph.nodes()) {
        color.set(node.id, 0);
    }
    function dfs(id) {
        color.set(id, 1); // gray — currently on the recursion stack
        for (const edge of graph.outEdges(id)) {
            const action = traversalPolicy.dfsNeighbourAction(encodeColorState(color.get(edge.to)));
            if (action === 1) {
                // Back edge — cycle detected; reconstruct the cycle
                const cycle = [edge.to];
                let cur = id;
                while (traversalPolicy.cycleWalkContinuesK3(b(cur !== undefined), b(cur !== null), b(cur === edge.to)) === 1) {
                    cycle.unshift(cur);
                    cur = parent.get(cur);
                }
                cycle.unshift(edge.to);
                return cycle;
            }
            if (action === 2) {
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
        if (traversalPolicy.dfsRootPendingK3(b((color.get(node.id) ?? 0) === 0)) === 1) {
            const cycle = dfs(node.id);
            if (k3if(cycle !== null)) {
                return { hasCycle: true, cycle };
            }
        }
    }
    return { hasCycle: false };
}
