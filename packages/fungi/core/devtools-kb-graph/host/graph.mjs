import { k3if } from "./_k3.mjs";
// =============================================================================
// graph.ts — builds a node/edge graph from scanner results.
// =============================================================================
// Raw/absorbed subdirs: their .md are indexed as link TARGETS (so curated docs can
// reference them and resolve), but they are ARCHIVAL raw material — their own outbound
// dangling refs (to un-absorbed R-AND-D siblings) and their orphan-status are NOT a
// curation-hygiene signal, so they are scored separately, not in the headline counts.
const RAW_SUBDIR_RE = /\/(rd-absorbed|defensive-publications)\//;
function isRaw(doc) {
    return RAW_SUBDIR_RE.test(doc.path.replace(/\\/g, "/"));
}
export function buildKBGraph(scanResult) {
    const { docs, edges } = scanResult;
    // Known doc ids (ALL docs, incl. raw subdirs — so links INTO them resolve).
    const knownIds = new Set(docs.map(d => d.id));
    // Which source ids are raw/absorbed (edge origin classification).
    const rawIds = new Set(docs.filter(isRaw).map(d => d.id));
    // Stale links: edges pointing to non-existent docs, split by whether the SOURCE is raw.
    const staleLinks = []; // curated origin
    const rawStaleLinks = []; // archival origin
    const validEdges = [];
    for (const edge of edges) {
        if (k3if(knownIds.has(edge.to))) {
            validEdges.push(edge);
        }
        else if (k3if(edge.kind === "link")) {
            // a real [](…) hyperlink to a non-existent doc = a broken link
            const line = `${edge.from} → ${edge.to} ("${edge.linkText}")`;
            (rawIds.has(edge.from) ? rawStaleLinks : staleLinks).push(line);
        }
        // else: a prose/`backtick`/"See:" MENTION of a missing filename — not a broken hyperlink
    }
    // Inbound set from valid edges (any origin — a raw note linking to a curated doc still
    // counts as inbound, so the curated doc is not an orphan).
    const hasInbound = new Set();
    for (const edge of validEdges)
        hasInbound.add(edge.to);
    const orphans = []; // curated docs with no inbound edge
    const rawOrphans = []; // archival docs with no inbound edge
    for (const d of docs) {
        if (k3if(hasInbound.has(d.id)))
            continue;
        (isRaw(d) ? rawOrphans : orphans).push(d.id);
    }
    // Unique FUNGI codes across all docs
    const allFungiCodes = new Set();
    for (const doc of docs) {
        for (const code of doc.lnlCodes)
            allFungiCodes.add(code);
    }
    return {
        nodes: docs,
        edges: validEdges,
        orphans,
        staleLinks,
        rawStaleLinks,
        rawOrphans,
        stats: {
            totalDocs: docs.length,
            totalEdges: validEdges.length,
            totalFungiCodes: allFungiCodes.size,
            orphanCount: orphans.length,
            staleLinkCount: staleLinks.length,
            rawStaleLinkCount: rawStaleLinks.length,
            rawOrphanCount: rawOrphans.length,
        },
    };
}
