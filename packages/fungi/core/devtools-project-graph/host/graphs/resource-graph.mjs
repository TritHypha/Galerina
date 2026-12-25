import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — ResourceLifecycleGraph
//
// State machine graph for Galerina runtime resource lifecycle.
// States: declared → planned → initializing → ready → failed → shutting_down → closed
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
import { FUNGI_PGRAPH_002, FUNGI_PGRAPH_005 } from "../core/types.mjs";
import { updateNode } from "../algorithms/fixpoint.mjs";
export function validateTransition(from, to) {
    if (k3if(from === "declared")) {
        return to === "planned" || to === "failed";
    }
    if (k3if(from === "planned")) {
        return to === "initializing" || to === "failed";
    }
    if (k3if(from === "initializing")) {
        return to === "ready" || to === "failed";
    }
    if (k3if(from === "ready")) {
        return to === "shutting_down" || to === "failed";
    }
    if (k3if(from === "failed")) {
        return to === "shutting_down";
    }
    if (k3if(from === "shutting_down")) {
        return to === "closed" || to === "failed";
    }
    return false;
}
/**
 * Build a ResourceLifecycleGraph with one node per resource.
 * The graph edges represent the state machine transitions common to all
 * resources (not instance-specific history). For instance-specific
 * lifecycle tracking, use advanceState().
 */
export function buildResourceLifecycleGraph(resources) {
    const builder = new GraphBuilder();
    for (const r of resources) {
        builder.addNode(r.resourceName, {
            resourceName: r.resourceName,
            scope: r.scope,
            state: r.initialState ?? "declared",
        });
    }
    return builder.build();
}
/**
 * Advance a resource to a new state, returning an updated immutable graph.
 * Validates the transition is permitted by the state machine.
 */
export function advanceState(graph, resourceName, nextState, options) {
    const node = graph.node(resourceName);
    if (k3if(node === undefined)) {
        return {
            ok: false,
            diagnostic: {
                ...FUNGI_PGRAPH_002,
                message: `Resource "${resourceName}" not found in the lifecycle graph.`,
            },
        };
    }
    if (k3if(!validateTransition(node.data.state, nextState))) {
        return {
            ok: false,
            diagnostic: {
                ...FUNGI_PGRAPH_005,
                message: `Cannot transition resource "${resourceName}" from "${node.data.state}" to "${nextState}".`,
            },
        };
    }
    const updated = updateNode(graph, resourceName, (current) => ({
        ...current,
        state: nextState,
        initializedAt: nextState === "ready" ? (options.timestamp ?? new Date().toISOString()) : current.initializedAt,
        closedAt: nextState === "closed" ? (options.timestamp ?? new Date().toISOString()) : current.closedAt,
        failureReason: nextState === "failed" ? options.failureReason : undefined,
    }));
    return { ok: true, graph: updated };
}
