import { b, createOrderedMap, isSafeI64, toI64, traversalPolicy } from "../_k3.mjs";

/**
 * Topological sort using Kahn's algorithm.
 *
 * Returns `{ order: NodeId[] }` for DAGs.
 * Returns `{ order: NodeId[], cycle: NodeId[] }` when a cycle is detected;
 * `order` will contain nodes processed before the cycle was found.
 */
export function topoSort(graph) {
    const inDegree = createOrderedMap();
    // Initialise all nodes with in-degree 0
    for (const node of graph.nodes()) {
        inDegree.set(node.id, 0);
    }
    // Count in-degrees
    for (const edge of graph.edges()) {
        inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
    // Seed the queue with all zero-in-degree nodes
    const queue = [];
    for (const [id, deg] of inDegree) {
        if (traversalPolicy.degreeZeroK3(b(isSafeI64(deg)), toI64(deg)) === 1)
            queue.push(id);
    }
    const order = [];
    while (traversalPolicy.queueNonEmptyK3(b(queue.length > 0)) === 1) {
        const current = queue.shift();
        order.push(current);
        for (const edge of graph.outEdges(current)) {
            const newDeg = (inDegree.get(edge.to) ?? 0) - 1;
            inDegree.set(edge.to, newDeg);
            if (traversalPolicy.degreeZeroK3(b(isSafeI64(newDeg)), toI64(newDeg)) === 1) {
                queue.push(edge.to);
            }
        }
    }
    const nodeCount = graph.nodeCount;
    if (traversalPolicy.topoCycleK3(b(isSafeI64(order.length)), toI64(order.length), b(isSafeI64(nodeCount)), toI64(nodeCount)) === 1) {
        // Nodes with remaining in-degree > 0 are part of a cycle
        const cycleNodes = [];
        for (const [id, deg] of inDegree) {
            if (traversalPolicy.degreePositiveK3(b(deg > 0)) === 1)
                cycleNodes.push(id);
        }
        return { order, cycle: cycleNodes };
    }
    return { order };
}
