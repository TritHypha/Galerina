// =============================================================================
// graph.mjs — builds a node/edge graph from scanner results (zero-trust WASM).
// =============================================================================

import { policy, b, createStringSet, isRawDocPath } from "./_k3.mjs";

export function buildKBGraph(scanResult) {
  const { docs, edges } = scanResult;

  // Known doc ids (ALL docs, incl. raw subdirs — so links INTO them resolve).
  const knownIds = createStringSet();
  // Which source ids are raw/absorbed (edge origin classification).
  const rawIds = createStringSet();
  for (const d of docs) {
    knownIds.add(d.id);
    if (isRawDocPath(d.path)) rawIds.add(d.id);
  }

  // Stale links: edges pointing to non-existent docs, split by whether the SOURCE is raw.
  const staleLinks = [];      // curated origin
  const rawStaleLinks = [];   // archival origin
  const validEdges = [];
  for (const edge of edges) {
    const outcome = policy.classifyEdgeOutcome(
      b(knownIds.has(edge.to)),
      b(edge.kind === "link"),
      b(rawIds.has(edge.from)),
    );
    if (outcome === 1) {
      validEdges.push(edge);
    } else if (outcome === 2) {
      staleLinks.push(`${edge.from} → ${edge.to} ("${edge.linkText}")`);
    } else if (outcome === 3) {
      rawStaleLinks.push(`${edge.from} → ${edge.to} ("${edge.linkText}")`);
    }
  }

  // Inbound set from valid edges (any origin — a raw note linking to a curated doc still
  // counts as inbound, so the curated doc is not an orphan).
  const hasInbound = createStringSet();
  for (const edge of validEdges) hasInbound.add(edge.to);

  const orphans = [];      // curated docs with no inbound edge
  const rawOrphans = [];   // archival docs with no inbound edge
  for (const d of docs) {
    const outcome = policy.classifyOrphanOutcome(
      b(hasInbound.has(d.id)),
      b(isRawDocPath(d.path)),
    );
    if (outcome === 1) orphans.push(d.id);
    else if (outcome === 2) rawOrphans.push(d.id);
  }

  // Unique FUNGI codes across all docs
  const allFungiCodes = createStringSet();
  for (const doc of docs) {
    for (const code of doc.lnlCodes) allFungiCodes.add(code);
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
