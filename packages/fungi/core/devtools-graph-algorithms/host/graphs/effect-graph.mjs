import { k3if } from "../_k3.mjs";
import { GraphBuilder } from "../core/builder.mjs";

/**
 * Builds an EffectGraph from a list of flow descriptors.
 *
 * Each flow becomes a node; each call relationship becomes a directed edge
 * from caller to callee with callType "direct".
 *
 * Flows referenced by `calls` that are not explicitly listed as descriptors
 * are added automatically as nodes with empty effect arrays so the graph
 * remains consistent.
 */
export function buildEffectGraph(flows) {
    const builder = new GraphBuilder();
    // First pass: add all declared flow nodes
    for (const flow of flows) {
        builder.addNode(flow.name, {
            flowName: flow.name,
            declaredEffects: flow.declaredEffects,
            inferredEffects: [],
        });
    }
    // Second pass: ensure referenced callee nodes exist and add edges
    for (const flow of flows) {
        for (const callee of flow.calls) {
            if (k3if(!builder["nodes"].has(callee))) {
                builder.addNode(callee, {
                    flowName: callee,
                    declaredEffects: [],
                    inferredEffects: [],
                });
            }
            builder.addEdge(flow.name, callee, { callType: "direct" });
        }
    }
    return builder.build();
}
