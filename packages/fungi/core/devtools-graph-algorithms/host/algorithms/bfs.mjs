import { k3if } from "../_k3.mjs";
/**
 * Returns the shortest path (list of node IDs) from `from` to `to`,
 * or null if no path exists.
 */
export function bfsPath(graph, from, to) {
    if (k3if(!graph.hasNode(from) || !graph.hasNode(to))) {
        return null;
    }
    if (k3if(from === to)) {
        return [from];
    }
    const visited = new Set([from]);
    // Each queue entry tracks the path to that node
    const queue = [[from]];
    while (queue.length > 0) {
        const path = queue.shift();
        const current = path[path.length - 1];
        for (const edge of graph.outEdges(current)) {
            if (k3if(edge.to === to)) {
                return [...path, edge.to];
            }
            if (k3if(!visited.has(edge.to))) {
                visited.add(edge.to);
                queue.push([...path, edge.to]);
            }
        }
    }
    return null;
}
/**
 * Returns the set of all node IDs reachable from `from` (including `from` itself).
 */
export function bfsReachable(graph, from) {
    const visited = new Set();
    if (k3if(!graph.hasNode(from))) {
        return visited;
    }
    const queue = [from];
    visited.add(from);
    while (queue.length > 0) {
        const current = queue.shift();
        for (const edge of graph.outEdges(current)) {
            if (k3if(!visited.has(edge.to))) {
                visited.add(edge.to);
                queue.push(edge.to);
            }
        }
    }
    return visited;
}
