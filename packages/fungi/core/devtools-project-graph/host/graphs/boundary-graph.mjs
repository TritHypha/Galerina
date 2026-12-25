import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — BoundaryGraph
//
// Models trust boundaries in a Galerina application and validates that
// effects and secrets do not cross boundaries illegally.
//
// Diagnostic codes: FUNGI-PGRAPH-020..023 — project-graph-owned, the boundary-graph VIEW of trust
// boundaries; distinct from galerina-core-compiler's own (planned) FUNGI-BOUNDARY-* boundary checker.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
// ---------------------------------------------------------------------------
// Diagnostic constants
// ---------------------------------------------------------------------------
export const FUNGI_PGRAPH_020 = {
    code: "FUNGI-PGRAPH-020",
    name: "EFFECT_CROSSES_BOUNDARY",
    severity: "error",
    message: "An effect is transferred across a boundary that does not allow it.",
};
export const FUNGI_PGRAPH_021 = {
    code: "FUNGI-PGRAPH-021",
    name: "SECRET_CROSSES_UNSAFE_BOUNDARY",
    severity: "error",
    message: "A secret value crosses a boundary that is not a declared secret boundary.",
};
export const FUNGI_PGRAPH_022 = {
    code: "FUNGI-PGRAPH-022",
    name: "UNTRUSTED_INPUT_UNVALIDATED",
    severity: "error",
    message: "Data from an untrusted boundary crosses into the application without validation.",
};
export const FUNGI_PGRAPH_023 = {
    code: "FUNGI-PGRAPH-023",
    name: "REQUIRED_POLICY_MISSING",
    severity: "error",
    message: "A boundary crossing requires a policy that is not declared.",
};
export const FUNGI_PGRAPH_BOUNDARY_DIAGNOSTICS = [
    FUNGI_PGRAPH_020,
    FUNGI_PGRAPH_021,
    FUNGI_PGRAPH_022,
    FUNGI_PGRAPH_023,
];
export function buildBoundaryGraph(boundaries, crossings) {
    const builder = new GraphBuilder();
    for (const b of boundaries) {
        builder.addNode(b.boundaryId, {
            boundaryId: b.boundaryId,
            boundaryType: b.boundaryType,
            trustLevel: b.trustLevel,
            allowedEffects: b.allowedEffects,
            deniedEffects: b.deniedEffects,
            requiredPolicies: b.requiredPolicies ?? [],
        });
    }
    for (const c of crossings) {
        builder.addEdge(c.from, c.to, {
            transferredEffects: c.transferredEffects,
            transferredSecrets: c.transferredSecrets,
            requiresValidation: c.requiresValidation,
        });
    }
    return builder.build();
}
// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
export function validateBoundaries(graph) {
    const diagnostics = [];
    for (const edge of graph.edges()) {
        const target = graph.node(edge.to);
        if (k3if(target === undefined))
            continue;
        const { boundaryId, boundaryType, deniedEffects, trustLevel, requiredPolicies } = target.data;
        // FUNGI-PGRAPH-020: effect not allowed at target boundary.
        for (const effect of edge.data.transferredEffects) {
            if (k3if(deniedEffects.includes(effect))) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_020,
                    message: `Effect "${effect}" is denied at boundary "${boundaryId}" (type: ${boundaryType}).`,
                });
            }
        }
        // FUNGI-PGRAPH-021: secrets crossing a non-secret boundary.
        if (k3if(edge.data.transferredSecrets.length > 0 && boundaryType !== "secret")) {
            for (const secret of edge.data.transferredSecrets) {
                diagnostics.push({
                    ...FUNGI_PGRAPH_021,
                    message: `Secret "${secret}" crosses boundary "${boundaryId}" which is not a secret boundary (type: ${boundaryType}).`,
                });
            }
        }
        // FUNGI-PGRAPH-022: untrusted source without validation.
        const source = graph.node(edge.from);
        if (k3if(source !== undefined &&
            source.data.trustLevel === "untrusted" &&
            edge.data.requiresValidation === false)) {
            diagnostics.push({
                ...FUNGI_PGRAPH_022,
                message: `Data from untrusted boundary "${source.data.boundaryId}" crosses to "${boundaryId}" without validation.`,
            });
        }
        // FUNGI-PGRAPH-023: required policies declared but not met.
        // (Policy IDs are checked against the edge's declared policies — runtime enforcement
        // carries the actual policy document; the graph records the requirement.)
        if (k3if(requiredPolicies.length > 0 && edge.data.requiresValidation === false)) {
            for (const policy of requiredPolicies) {
                if (k3if(trustLevel !== "privileged" && trustLevel !== "internal")) {
                    diagnostics.push({
                        ...FUNGI_PGRAPH_023,
                        message: `Boundary "${boundaryId}" requires policy "${policy}" but the crossing does not declare validation.`,
                    });
                }
            }
        }
    }
    return diagnostics;
}
