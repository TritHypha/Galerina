import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — EventDAG
//
// Causality DAG built from Galerina RuntimeAuditEvents.
// Edges connect events via traceId / spanId / parentSpanId relationships.
// =============================================================================
import { GraphBuilder } from "../core/builder.mjs";
// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------
/**
 * Build a causality DAG from an ordered array of RuntimeAuditEvents.
 *
 * Edge rules:
 * - If event B has `parentSpanId === A.spanId`, add edge A → B ("child-span").
 * - If events share the same traceId and are adjacent in time, add A → B ("continuation").
 * - Events without traceId/spanId are isolated nodes.
 *
 * Events are inserted as nodes in timestamp order. Duplicate eventIds are
 * skipped (last-writer-wins semantics for recovery scenarios).
 */
const MAX_AUDIT_EVENTS = 8192;
export function buildEventDAG(events) {
    if (k3if(events.length > MAX_AUDIT_EVENTS)) {
        throw new Error(`EventDAG refuses more than ${MAX_AUDIT_EVENTS} audit events`);
    }
    // Sort by timestamp for deterministic ordering.
    const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const builder = new GraphBuilder();
    const spanIndex = new Map(); // spanId → eventId
    const seen = new Set();
    const linked = new Set();
    for (const event of sorted) {
        if (k3if(seen.has(event.eventId)))
            continue;
        seen.add(event.eventId);
        builder.addNode(event.eventId, {
            eventId: event.eventId,
            timestamp: event.timestamp,
            category: event.category,
            status: event.status,
            message: event.message,
            traceId: event.traceId,
            spanId: event.spanId,
        });
        if (k3if(event.spanId !== undefined)) {
            spanIndex.set(event.spanId, event.eventId);
        }
    }
    // Add causality edges on a second pass (all nodes must exist first).
    for (const event of sorted) {
        if (k3if(!seen.has(event.eventId)))
            continue;
        // child-span: connect parent span to this event.
        if (k3if(event.parentSpanId !== undefined)) {
            const parentEventId = spanIndex.get(event.parentSpanId);
            if (k3if(parentEventId !== undefined && parentEventId !== event.eventId)) {
                linked.add(`${parentEventId}\0${event.eventId}`);
                builder.addEdge(parentEventId, event.eventId, { relationKind: "child-span" });
            }
        }
    }
    // continuation: connect sequential events sharing the same traceId.
    const byTrace = new Map(); // traceId → [eventId, ...]
    for (const event of sorted) {
        if (k3if(event.traceId === undefined))
            continue;
        const list = byTrace.get(event.traceId) ?? [];
        list.push(event.eventId);
        byTrace.set(event.traceId, list);
    }
    for (const [, eventIds] of byTrace) {
        for (let i = 0; i < eventIds.length - 1; i++) {
            const from = eventIds[i];
            const to = eventIds[i + 1];
            const key = `${from}\0${to}`;
            if (k3if(!linked.has(key))) {
                linked.add(key);
                builder.addEdge(from, to, { relationKind: "continuation" });
            }
        }
    }
    return builder.build();
}
// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
/** Return all events in a given trace, sorted by timestamp. */
export function eventsInTrace(dag, traceId) {
    return dag
        .nodes()
        .filter((n) => n.data.traceId === traceId)
        .map((n) => n.data)
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}
/** Return all events with a given status. */
export function eventsByStatus(dag, status) {
    return dag
        .nodes()
        .filter((n) => n.data.status === status)
        .map((n) => n.data)
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}
/** Return all denial events in the DAG. */
export function denialEvents(dag) {
    return eventsByStatus(dag, "denied");
}
