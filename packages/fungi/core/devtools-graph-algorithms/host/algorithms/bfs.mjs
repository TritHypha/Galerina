import { b, createOrderedSet, publicSet, traversalPolicy } from "../_k3.mjs";

/**
 * Returns the shortest path (list of node IDs) from `from` to `to`,
 * or null if no path exists.
 */
export function bfsPath(graph, from, to) {
    if (traversalPolicy.pathEndpointsPresentK3(b(graph.hasNode(from)), b(graph.hasNode(to))) !== 1) {
        return null;
    }
    if (traversalPolicy.sameNodeK3(b(from === to)) === 1) {
        return [from];
    }
    const visited = createOrderedSet([from]);
    const queue = [[from]];
    while (traversalPolicy.queueNonEmptyK3(b(queue.length > 0)) === 1) {
        const path = queue.shift();
        const current = path[path.length - 1];
        for (const edge of graph.outEdges(current)) {
            if (traversalPolicy.sameNodeK3(b(edge.to === to)) === 1) {
                return [...path, edge.to];
            }
            if (traversalPolicy.unvisitedK3(b(visited.has(edge.to))) === 1) {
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
    const visited = createOrderedSet();
    if (traversalPolicy.pathEndpointsPresentK3(b(graph.hasNode(from)), 1) !== 1) {
        return publicSet(visited.valueList());
    }
    const queue = [from];
    visited.add(from);
    while (traversalPolicy.queueNonEmptyK3(b(queue.length > 0)) === 1) {
        const current = queue.shift();
        for (const edge of graph.outEdges(current)) {
            if (traversalPolicy.unvisitedK3(b(visited.has(edge.to))) === 1) {
                visited.add(edge.to);
                queue.push(edge.to);
            }
        }
    }
    return publicSet(visited.valueList());
}
