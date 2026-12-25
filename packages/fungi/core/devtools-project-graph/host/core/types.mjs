// =============================================================================
// fungi-graph — core types
//
// All graph structures in the library are parameterised on N (node data) and
// E (edge data). NodeId is always a plain string for JSON compatibility and
// deterministic ordering.
// =============================================================================
// ---------------------------------------------------------------------------
// FUNGI-PGRAPH diagnostic constants — project-graph-owned; distinct from flowgraph's FUNGI-GRAPH-*
// ---------------------------------------------------------------------------
/** A cycle was found in a graph that must be a DAG. */
export const FUNGI_PGRAPH_001 = {
    code: "FUNGI-PGRAPH-001",
    name: "CYCLE_DETECTED",
    severity: "error",
    message: "Graph contains a cycle where a directed acyclic graph is required.",
};
/** A referenced node does not exist in the graph. */
export const FUNGI_PGRAPH_002 = {
    code: "FUNGI-PGRAPH-002",
    name: "NODE_NOT_FOUND",
    severity: "error",
    message: "Referenced node does not exist in the graph.",
};
/** A declared dependency could not be resolved to an existing node. */
export const FUNGI_PGRAPH_003 = {
    code: "FUNGI-PGRAPH-003",
    name: "DEPENDENCY_MISSING",
    severity: "error",
    message: "A declared dependency was not found in the graph.",
};
/** Iterative fixpoint propagation did not converge within the allowed iterations. */
export const FUNGI_PGRAPH_004 = {
    code: "FUNGI-PGRAPH-004",
    name: "FIXPOINT_TIMEOUT",
    severity: "error",
    message: "Iterative fixpoint propagation did not converge within the maximum allowed iterations.",
};
/** A resource lifecycle state transition is not permitted by the state machine. */
export const FUNGI_PGRAPH_005 = {
    code: "FUNGI-PGRAPH-005",
    name: "INVALID_TRANSITION",
    severity: "error",
    message: "Resource lifecycle state transition is not permitted.",
};
export const FUNGI_PGRAPH_DIAGNOSTICS = [
    FUNGI_PGRAPH_001,
    FUNGI_PGRAPH_002,
    FUNGI_PGRAPH_003,
    FUNGI_PGRAPH_004,
    FUNGI_PGRAPH_005,
];
