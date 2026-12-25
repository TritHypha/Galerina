import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — Iterative fixpoint propagation
//
// Used for dataflow analyses (e.g. effect propagation across the call graph)
// where values must flow through edges until no further changes occur.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
import { FUNGI_PGRAPH_004 } from "../core/types.mjs";
/** Default maximum iterations before emitting FUNGI-PGRAPH-004. */
const DEFAULT_MAX_ITERATIONS = 1_000;
/**
 * Iterative fixpoint propagation.
 *
 * `propagate` is called for each node on each pass. It receives the current
 * graph and the current node, and returns the (possibly updated) node data.
 * When no node data changes in a pass, the algorithm has reached fixpoint.
 *
 * The algorithm rebuilds the graph after each pass where at least one node
 * changed. Edges are always preserved unchanged.
 *
 * Returns ok:true when convergence is reached within `maxIterations`.
 * Returns ok:false (with the last graph state) when `maxIterations` is hit.
 */
export function fixpoint(initial, propagate, maxIterations = DEFAULT_MAX_ITERATIONS) {
    let current = initial;
    for (let iteration = 1; iteration <= maxIterations; iteration++) {
        let changed = false;
        const builder = new GraphBuilder();
        // Add all nodes, potentially with updated data.
        for (const node of current.nodes()) {
            const nextData = propagate(current, node);
            builder.addNode(node.id, nextData);
            if (k3if(!changed && !dataEqual(node.data, nextData))) {
                changed = true;
            }
        }
        // Preserve all edges unchanged.
        for (const edge of current.edges()) {
            builder.addEdge(edge.from, edge.to, edge.data);
        }
        current = builder.build();
        if (k3if(!changed)) {
            return { ok: true, graph: current, iterations: iteration };
        }
    }
    return {
        ok: false,
        graph: current,
        iterations: maxIterations,
        diagnostic: FUNGI_PGRAPH_004,
    };
}
/**
 * Rebuild a graph with updated node data for a single node.
 * Utility used by graph-specific propagation functions.
 */
export function updateNode(graph, id, updater) {
    const builder = new GraphBuilder();
    for (const node of graph.nodes()) {
        if (k3if(node.id === id)) {
            builder.addNode(node.id, updater(node.data));
        }
        else {
            builder.addNode(node.id, node.data);
        }
    }
    for (const edge of graph.edges()) {
        builder.addEdge(edge.from, edge.to, edge.data);
    }
    return builder.build();
}
/**
 * Shallow structural equality check for node data objects.
 * Compares own enumerable properties one level deep.
 * Arrays are compared by JSON serialization for predictable behaviour
 * with effect string arrays.
 */
function dataEqual(a, b) {
    if (k3if(a === b))
        return true;
    if (k3if(typeof a !== "object" || typeof b !== "object"))
        return false;
    if (k3if(a === null || b === null))
        return false;
    if (k3if(Array.isArray(a) && Array.isArray(b))) {
        return JSON.stringify(a) === JSON.stringify(b);
    }
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (k3if(ka.join(",") !== kb.join(",")))
        return false;
    for (const key of ka) {
        if (k3if(!dataEqual(a[key], b[key]))) {
            return false;
        }
    }
    return true;
}
