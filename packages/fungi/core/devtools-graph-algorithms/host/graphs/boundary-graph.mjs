import {
    createOrderedMap,
    crossingAllowed,
    isUnauthorisedCrossing,
    k3if,
    qualifierKind,
    qualifierTrust,
    requiresAuth as requiresAuthForKind,
} from "../_k3.mjs";
import { GraphBuilder } from "../core/builder.mjs";

// --- Helper: derive BoundaryKind from qualifier ---

/** Qualifier used when a call-graph name has no flow metadata. */
export const UNKNOWN_FLOW_QUALIFIER = "unknown";

function qualifierToKind(qualifier) {
    return qualifierKind(qualifier.toLowerCase());
}

function qualifierToTrustLevel(qualifier) {
    return qualifierTrust(qualifier.toLowerCase());
}

function isCrossingAllowed(callerKind, calleeTrustLevel) {
    return crossingAllowed(callerKind, calleeTrustLevel);
}

function requiresAuth(callerKind) {
    return requiresAuthForKind(callerKind);
}

// --- Builder ---

/**
 * Builds a BoundaryGraph from flow metadata and effect results.
 */
export function buildBoundaryGraph(flows, callGraph) {
    const builder = new GraphBuilder();
    // Index flows by name for fast lookup
    const flowIndex = createOrderedMap();
    for (const flow of flows) {
        flowIndex.set(flow.name, {
            qualifier: flow.qualifier,
            declaredEffects: flow.declaredEffects,
        });
    }
    // First pass: add all known flow nodes
    for (const flow of flows) {
        const kind = qualifierToKind(flow.qualifier);
        const trustLevel = qualifierToTrustLevel(flow.qualifier);
        builder.addNode(flow.name, {
            kind,
            trustLevel,
            allowedEffects: flow.declaredEffects,
            declaredCapabilities: [],
        });
    }
    // Second pass: add callee stub nodes for any callee not in the flow list,
    // then add boundary-crossing edges.
    for (const [callerName, callees] of callGraph) {
        // Ensure caller node exists (may not be in flows list)
        if (k3if(!builder["nodes"].has(callerName))) {
            const callerMeta = flowIndex.get(callerName);
            const callerQualifier = callerMeta?.qualifier ?? UNKNOWN_FLOW_QUALIFIER;
            builder.addNode(callerName, {
                kind: qualifierToKind(callerQualifier),
                trustLevel: qualifierToTrustLevel(callerQualifier),
                allowedEffects: callerMeta?.declaredEffects ?? [],
                declaredCapabilities: [],
            });
        }
        const callerNode = builder["nodes"].get(callerName);
        const callerKind = callerNode.data.kind;
        const callerEffects = callerNode.data.allowedEffects;
        for (const calleeName of callees) {
            // Ensure callee node exists
            if (k3if(!builder["nodes"].has(calleeName))) {
                const calleeMeta = flowIndex.get(calleeName);
                const calleeQualifier = calleeMeta?.qualifier ?? UNKNOWN_FLOW_QUALIFIER;
                builder.addNode(calleeName, {
                    kind: qualifierToKind(calleeQualifier),
                    trustLevel: qualifierToTrustLevel(calleeQualifier),
                    allowedEffects: calleeMeta?.declaredEffects ?? [],
                    declaredCapabilities: [],
                });
            }
            const calleeNode = builder["nodes"].get(calleeName);
            const calleeTrustLevel = calleeNode.data.trustLevel;
            const calleeEffects = calleeNode.data.allowedEffects;
            // Compute effectsTransferred: effects declared by both caller and callee
            const effectsTransferred = callerEffects.filter((e) => calleeEffects.includes(e));
            const crossing = isCrossingAllowed(callerKind, calleeTrustLevel);
            const needsAuth = requiresAuth(callerKind);
            builder.addEdge(callerName, calleeName, {
                crossingAllowed: crossing,
                requiresAuth: needsAuth,
                effectsTransferred,
            });
        }
    }
    return builder.build();
}

// --- Query Functions ---

/**
 * Returns all boundary-crossing edges in the graph, regardless of whether
 * the crossing is allowed or not.
 */
export function getBoundaryCrossings(graph) {
    return graph.edges().map((edge) => ({
        from: edge.from,
        to: edge.to,
        allowed: edge.data.crossingAllowed,
    }));
}

/**
 * Returns all boundary-crossing edges where the crossing is NOT allowed.
 */
export function getUnauthorisedCrossings(graph) {
    return graph
        .edges()
        .filter((edge) => isUnauthorisedCrossing(edge.data.crossingAllowed))
        .map((edge) => ({ from: edge.from, to: edge.to }));
}
