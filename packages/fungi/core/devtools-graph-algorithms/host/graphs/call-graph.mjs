import { createOrderedMap, k3if } from "../_k3.mjs";
import { GraphBuilder } from "../core/builder.mjs";

/**
 * Builds a CallGraph from a list of flow descriptors.
 *
 * Each flow becomes a node keyed by its name. Each entry in `calledFlows`
 * becomes a directed edge from the caller to the callee. Callees that are
 * not explicitly listed as descriptors are added as stub nodes with an
 * empty qualifier so the graph remains structurally valid.
 */
export function buildCallGraph(flows) {
    const builder = new GraphBuilder();
    // First pass: add all declared flow nodes
    for (const flow of flows) {
        builder.addNode(flow.name, {
            flowName: flow.name,
            qualifier: flow.qualifier,
        });
    }
    // Build a qualifier lookup for known flows
    const qualifierMap = createOrderedMap(flows.map((f) => [f.name, f.qualifier]));
    // Second pass: ensure callee nodes exist and add edges
    for (const flow of flows) {
        for (const callee of flow.calledFlows) {
            if (k3if(!builder["nodes"].has(callee))) {
                builder.addNode(callee, {
                    flowName: callee,
                    qualifier: qualifierMap.get(callee) ?? "",
                });
            }
            builder.addEdge(flow.name, callee, { callSite: `${flow.name}->${callee}` });
        }
    }
    return builder.build();
}
