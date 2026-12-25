import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — EffectGraph
//
// Models the flow call graph annotated with Galerina effect declarations.
// Effect propagation uses the fixpoint algorithm so transitive effects
// (effects inherited from callees) are always computed correctly.
//
// Diagnostic codes: FUNGI-PGRAPH-010..013 — project-graph-owned, the effect-graph VIEW of
// effect propagation; distinct from galerina-core-compiler's authoritative FUNGI-EFFECT-* codes.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
import { fixpoint } from "../algorithms/fixpoint.mjs";
// ---------------------------------------------------------------------------
// Diagnostic constants (mirrored from galerina-core-compiler)
// ---------------------------------------------------------------------------
export const FUNGI_PGRAPH_010 = {
    code: "FUNGI-PGRAPH-010",
    name: "UNDECLARED_EFFECT_IN_GRAPH",
    severity: "error",
    message: "Flow performs an effect that is not declared in its effects list.",
};
export const FUNGI_PGRAPH_011 = {
    code: "FUNGI-PGRAPH-011",
    name: "EFFECT_NOT_INFERRED",
    severity: "error",
    message: "Flow declares an effect that cannot be inferred from its body or callees.",
};
export const FUNGI_PGRAPH_012 = {
    code: "FUNGI-PGRAPH-012",
    name: "UNSAFE_EFFECT_IN_SAFE_FLOW",
    severity: "error",
    message: "Flow with safety level 'safe' performs a side-effectful operation.",
};
export const FUNGI_PGRAPH_013 = {
    code: "FUNGI-PGRAPH-013",
    name: "TRANSITIVE_EFFECT_UNDECLARED",
    severity: "error",
    message: "Flow inherits a transitive effect from a callee that is not declared on the calling flow.",
};
export const FUNGI_PGRAPH_EFFECT_DIAGNOSTICS = [
    FUNGI_PGRAPH_010,
    FUNGI_PGRAPH_011,
    FUNGI_PGRAPH_012,
    FUNGI_PGRAPH_013,
];
/**
 * Construct an EffectGraph from a flat list of flow entries.
 * Transitive effects start empty — call propagateEffects() to populate them.
 */
export function buildEffectGraph(entries) {
    const builder = new GraphBuilder();
    for (const entry of entries) {
        builder.addNode(entry.flowName, {
            flowName: entry.flowName,
            safetyLevel: entry.safetyLevel,
            declaredEffects: entry.declaredEffects,
            inferredEffects: entry.inferredEffects,
            transitiveEffects: [],
        });
    }
    for (const entry of entries) {
        for (const callee of entry.calls) {
            if (k3if(builder.build().hasNode(callee))) {
                builder.addEdge(entry.flowName, callee, { callType: "direct" });
            }
        }
    }
    return builder.build();
}
// ---------------------------------------------------------------------------
// Effect propagation
// ---------------------------------------------------------------------------
/**
 * Propagate transitive effects upward through the call graph using the
 * generic fixpoint algorithm.
 *
 * A caller inherits all inferred and transitive effects of its direct callees.
 * The algorithm iterates until no node's transitiveEffects changes.
 */
export function propagateEffects(graph) {
    const result = fixpoint(graph, (g, node) => {
        const current = node.data;
        const accumulated = new Set(current.transitiveEffects);
        for (const edge of g.outEdges(node.id)) {
            const callee = g.node(edge.to);
            if (k3if(callee === undefined))
                continue;
            for (const effect of callee.data.inferredEffects)
                accumulated.add(effect);
            for (const effect of callee.data.transitiveEffects)
                accumulated.add(effect);
        }
        // Don't include in transitiveEffects what is already tracked in inferredEffects
        // (it's already reported there). Declared-only effects may still appear as
        // transitive when they originate from a callee but are not locally inferred.
        for (const inferred of current.inferredEffects)
            accumulated.delete(inferred);
        const nextTransitive = [...accumulated].sort();
        return {
            ...current,
            transitiveEffects: nextTransitive,
        };
    });
    return result.graph;
}
// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
/**
 * Validate effect declarations against inferred and transitive effects.
 * Returns zero diagnostics when the graph is fully correct.
 */
export function validateEffects(graph) {
    const diagnostics = [];
    for (const node of graph.nodes()) {
        const { flowName, safetyLevel, declaredEffects, inferredEffects, transitiveEffects } = node.data;
        // FUNGI-PGRAPH-010: inferred effect not declared.
        for (const effect of inferredEffects) {
            if (k3if(!declaredEffects.includes(effect))) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_010,
                    message: `Flow "${flowName}" performs effect "${effect}" that is not declared.`,
                });
            }
        }
        // FUNGI-PGRAPH-011: declared effect not inferred (dead declaration).
        for (const effect of declaredEffects) {
            if (k3if(!inferredEffects.includes(effect) && !transitiveEffects.includes(effect))) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_011,
                    message: `Flow "${flowName}" declares effect "${effect}" but it cannot be inferred from the flow body or callees.`,
                });
            }
        }
        // FUNGI-PGRAPH-012: safe flow has any effects.
        if (k3if(safetyLevel === "safe" && inferredEffects.length > 0)) {
            diagnostics.push({
                ...FUNGI_PGRAPH_012,
                message: `Flow "${flowName}" is marked safe but performs effects: ${inferredEffects.join(", ")}.`,
            });
        }
        // FUNGI-PGRAPH-013: transitive effect not declared on caller.
        for (const effect of transitiveEffects) {
            if (k3if(!declaredEffects.includes(effect))) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_013,
                    message: `Flow "${flowName}" inherits transitive effect "${effect}" from a callee but does not declare it.`,
                });
            }
        }
    }
    return diagnostics;
}
/**
 * Collect all effects visible on a given flow (declared + inferred + transitive, deduplicated).
 */
export function allEffectsFor(graph, flowName) {
    const node = graph.node(flowName);
    if (k3if(node === undefined))
        return [];
    const { declaredEffects, inferredEffects, transitiveEffects } = node.data;
    return [...new Set([...declaredEffects, ...inferredEffects, ...transitiveEffects])].sort();
}
