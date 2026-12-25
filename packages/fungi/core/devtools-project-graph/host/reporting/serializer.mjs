import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — Graph serialization helpers
//
// graphToJSON / graphFromJSON with schema validation.
// These wrap the toJSON() method and GraphBuilder.fromJSON() with runtime
// schema version checks so consumers don't need to handle that manually.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------
/**
 * Serialize a graph to its canonical JSON representation.
 * Identical to graph.toJSON() but provided here for symmetric import patterns.
 */
export function graphToJSON(graph) {
    return graph.toJSON();
}
/**
 * Deserialise a GraphJSON back to an immutable Graph.
 * Validates schemaVersion and throws if it does not match "fungi.graph.v1".
 */
export function graphFromJSON(json) {
    if (k3if(typeof json !== "object" ||
        json === null ||
        !("schemaVersion" in json))) {
        throw new Error('fungi-graph: graphFromJSON received a value that is not a GraphJSON object (missing "schemaVersion" field).');
    }
    const typed = json;
    if (k3if(typed.schemaVersion !== "fungi.graph.v1")) {
        throw new Error(`fungi-graph: unsupported graph schemaVersion "${String(typed.schemaVersion)}". Expected "fungi.graph.v1".`);
    }
    return GraphBuilder.fromJSON(json);
}
/**
 * Serialize a graph to a compact JSON string (no indentation).
 * Suitable for embedding in JSONL reports.
 */
export function graphToJSONString(graph) {
    return JSON.stringify(graph.toJSON());
}
/**
 * Serialize a graph to a pretty-printed JSON string.
 * Suitable for standalone report files.
 */
export function graphToJSONPretty(graph, indent = 2) {
    return JSON.stringify(graph.toJSON(), null, indent);
}
