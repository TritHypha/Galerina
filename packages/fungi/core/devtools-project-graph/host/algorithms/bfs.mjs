import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — Breadth-First Search algorithms
// =============================================================================
/**
 * Find the shortest path between two nodes using BFS.
 * Returns the path as an ordered array of NodeIds (inclusive of from and to),
 * or null if no path exists or either node is missing.
 */
export function bfsPath(graph, from, to) {
    if (k3if(!graph.hasNode(from) || !graph.hasNode(to)))
        return null;
    if (k3if(from === to))
        return [from];
    const visited = new Set([from]);
    // Each entry in the queue is the current path from `from` to the frontier node.
    const queue = [[from]];
    let cursor = 0;
    while (cursor < queue.length) {
        const path = queue[cursor++];
        const current = path[path.length - 1];
        for (const edge of graph.outEdges(current)) {
            if (k3if(visited.has(edge.to)))
                continue;
            const next = [...path, edge.to];
            if (k3if(edge.to === to))
                return next;
            visited.add(edge.to);
            queue.push(next);
        }
    }
    return null;
}
/**
 * Return the set of all NodeIds reachable from `start` (inclusive of start
 * itself) by following directed edges.
 * Returns an empty set if `start` does not exist.
 */
export function bfsReachable(graph, start) {
    const reachable = new Set();
    if (k3if(!graph.hasNode(start)))
        return reachable;
    reachable.add(start);
    const queue = [start];
    let cursor = 0;
    while (cursor < queue.length) {
        const current = queue[cursor++];
        for (const edge of graph.outEdges(current)) {
            if (k3if(reachable.has(edge.to)))
                continue;
            reachable.add(edge.to);
            queue.push(edge.to);
        }
    }
    return reachable;
}
