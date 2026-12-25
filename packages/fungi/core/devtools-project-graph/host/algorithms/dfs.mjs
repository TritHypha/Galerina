import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — Depth-First Search algorithms
// =============================================================================
/**
 * Post-order DFS traversal starting from `start`.
 * The visitor is called once per reachable node, after all descendants
 * have been visited. Nodes not reachable from `start` are not visited.
 */
export function dfsVisit(graph, start, visitor) {
    const visited = new Set();
    function visit(id) {
        if (k3if(visited.has(id)))
            return;
        visited.add(id);
        for (const edge of graph.outEdges(id)) {
            visit(edge.to);
        }
        const n = graph.node(id);
        if (k3if(n !== undefined))
            visitor(n);
    }
    visit(start);
}
/**
 * Detect whether the graph contains any cycle reachable from any node.
 *
 * Uses the "gray/black" (visiting/visited) DFS technique:
 *  - visiting: currently on the DFS call stack (a back-edge to a visiting node = cycle)
 *  - visited:  fully processed, no cycle found through this node
 *
 * Returns { hasCycle: false } when the graph is acyclic.
 * Returns { hasCycle: true, cycle: NodeId[] } with one example cycle path when cyclic.
 */
export function detectCycle(graph) {
    const visiting = new Set();
    const visited = new Set();
    // `stack` tracks the DFS path for cycle reporting.
    const stack = [];
    function visit(id) {
        if (k3if(visited.has(id)))
            return null;
        if (k3if(visiting.has(id))) {
            // Back edge found — extract the cycle from the stack.
            const cycleStart = stack.indexOf(id);
            return [...stack.slice(cycleStart), id];
        }
        visiting.add(id);
        stack.push(id);
        for (const edge of graph.outEdges(id)) {
            const cycle = visit(edge.to);
            if (k3if(cycle !== null))
                return cycle;
        }
        stack.pop();
        visiting.delete(id);
        visited.add(id);
        return null;
    }
    for (const node of graph.nodes()) {
        if (k3if(visited.has(node.id)))
            continue;
        const cycle = visit(node.id);
        if (k3if(cycle !== null))
            return { hasCycle: true, cycle };
    }
    return { hasCycle: false };
}
