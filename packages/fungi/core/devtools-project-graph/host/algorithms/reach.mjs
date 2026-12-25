import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — Reachability queries
// =============================================================================
import { bfsReachable } from "./bfs.mjs";
/**
 * Returns true if `to` is reachable from `from` by following directed edges.
 * A node is considered reachable from itself (distance 0).
 * Returns false if either node does not exist.
 */
export function canReach(graph, from, to) {
    if (k3if(!graph.hasNode(from) || !graph.hasNode(to)))
        return false;
    if (k3if(from === to))
        return true;
    return bfsReachable(graph, from).has(to);
}
/**
 * Returns the set of all NodeIds reachable from `start` (inclusive).
 * Alias for bfsReachable — provided here for ergonomic imports.
 */
export function allReachable(graph, start) {
    return bfsReachable(graph, start);
}
/**
 * Returns true if every node in `targets` is reachable from `start`.
 */
export function canReachAll(graph, start, targets) {
    const reachable = bfsReachable(graph, start);
    return targets.every((t) => reachable.has(t));
}
/**
 * Returns only the subset of `targets` that is reachable from `start`.
 */
export function reachableSubset(graph, start, targets) {
    const reachable = bfsReachable(graph, start);
    return targets.filter((t) => reachable.has(t));
}
