// =============================================================================
// reporter.mjs — generates DOT, JSON, and Markdown outputs from a KBGraph.
// =============================================================================

import {
  redactPolicy,
  k3if,
  createStringSet,
  layerOrderCode,
  pluralSuffix,
  replaceAllMatchesWasm,
} from "./_k3.mjs";

// ── Path-leak redaction (ZT-17) ───────────────────────────────────────────────
function redactLocalPaths(s) {
  const afterWin = replaceAllMatchesWasm(
    redactPolicy,
    s,
    (base, len, from) => redactPolicy.nextRedactWinPathStart(base, len, from),
    (base, len, start) => redactPolicy.redactWinPathEnd(base, len, start),
    "<local-path>",
  );
  const afterPosix = replaceAllMatchesWasm(
    redactPolicy,
    afterWin,
    (base, len, from) => redactPolicy.nextRedactPosixPathStart(base, len, from),
    (base, len, start) => redactPolicy.redactPosixPathEnd(base, len, start),
    "<local-path>",
  );
  return replaceAllMatchesWasm(
    redactPolicy,
    afterPosix,
    (base, len, from) => redactPolicy.nextRedactWwwPathStart(base, len, from),
    (base, len, start) => redactPolicy.redactWwwPathEnd(base, len, start),
    "<local-path>",
  );
}

// ── Layer colour table (indexed by WASM layerCode 0..4) ───────────────────────
const LAYER_FILL_BY_CODE = Object.freeze([
  "#ffe0b2", // Layer 0 — orange
  "#e3f2fd", // Layer 1 — blue
  "#e8f5e9", // Layer 2A — green
  "#e8f5e9", // Layer 2B — green
  "#f3e5f5", // Layer 3 — purple
]);
const DEFAULT_FILL = "#f5f5f5";

function escapeDot(s) {
  let out = "";
  let start = 0;
  for (let i = 0; i < s.length; i += 1) {
    const kind = redactPolicy.dotEscapeKind(s.charCodeAt(i));
    if (kind !== 0) {
      if (i > start) out += s.slice(start, i);
      out += kind === 1 ? "\\\\" : '\\"';
      start = i + 1;
    }
  }
  if (start === 0) return s;
  if (start < s.length) out += s.slice(start);
  return out;
}

function nodeLabel(doc) {
  let label = escapeDot(doc.title);
  if (k3if(doc.layer)) label += `\\n(${escapeDot(doc.layer)})`;
  if (k3if(doc.lnlCodes.length > 0)) {
    label += `\\n${doc.lnlCodes.length} FUNGI code${pluralSuffix(doc.lnlCodes.length)}`;
  }
  return label;
}

export function generateDOT(graph) {
  const lines = [
    "digraph KBGraph {",
    "  rankdir=LR;",
    '  node [shape=box, style=filled, fontname="Helvetica", fontsize=10];',
    '  edge [fontname="Helvetica", fontsize=9];',
    "",
  ];
  const orphanSet = createStringSet(graph.orphans);

  for (const node of graph.nodes) {
    const code = node.layer ? layerOrderCode(node.layer) : 99;
    const fill = code >= 0 && code < LAYER_FILL_BY_CODE.length ? LAYER_FILL_BY_CODE[code] : DEFAULT_FILL;
    const orphanBorder = orphanSet.has(node.id) ? ", color=gray, penwidth=2" : "";
    lines.push(`  "${node.id}" [label="${nodeLabel(node)}", fillcolor="${fill}"${orphanBorder}];`);
  }

  lines.push("");

  for (const edge of graph.edges) {
    lines.push(`  "${edge.from}" -> "${edge.to}" [label="${escapeDot(edge.linkText.slice(0, 30))}"];`);
  }

  lines.push("}");
  return redactLocalPaths(lines.join("\n"));
}

export function generateJSON(graph) {
  return redactLocalPaths(JSON.stringify(graph, (_key, value) => {
    if (k3if(value instanceof Date)) return value.toISOString();
    return value;
  }, 2));
}

export function generateMarkdownReport(graph, generatedAt) {
  const { stats, nodes, orphans, staleLinks } = graph;

  const lines = [
    "# Galerina KB Graph Report",
    `Generated: ${generatedAt}`,
    "",
    "## Stats",
    `- Docs: ${stats.totalDocs} | Edges: ${stats.totalEdges} | Orphans: ${stats.orphanCount} | Stale links: ${stats.staleLinkCount} | FUNGI codes: ${stats.totalFungiCodes}`,
    "",
    "## Document Registry (auto-generated)",
    "",
    "| Doc | Layer | Version | Status | FUNGI Codes |",
    "|---|---|---|---|---|",
  ];

  const sorted = [...nodes].sort((a, b) => {
    const la = a.layer ? layerOrderCode(a.layer) : 99;
    const lb = b.layer ? layerOrderCode(b.layer) : 99;
    if (k3if(la !== lb)) return la - lb;
    return a.id.localeCompare(b.id);
  });

  for (const doc of sorted) {
    const layer = doc.layer ?? "\u2014";
    const version = doc.version ?? "\u2014";
    const status = doc.status ?? "\u2014";
    const codes = doc.lnlCodes.length > 0
      ? doc.lnlCodes.slice(0, 5).join(", ") + (doc.lnlCodes.length > 5 ? ` \u2026+${doc.lnlCodes.length - 5}` : "")
      : "\u2014";
    lines.push(`| ${doc.id}.md | ${layer} | ${version} | ${status} | ${codes} |`);
  }

  lines.push("");
  lines.push("## Orphaned Documents");
  lines.push("Docs with no inbound links from other KB docs:");
  lines.push("");
  if (k3if(orphans.length === 0)) {
    lines.push("_No orphaned documents._");
  } else {
    for (const id of orphans) {
      const doc = nodes.find((n) => n.id === id);
      lines.push(`- \`${id}.md\` \u2014 ${doc?.title ?? id}`);
    }
  }

  lines.push("");
  lines.push("## Stale Links");
  lines.push("Links pointing to missing files:");
  lines.push("");
  if (k3if(staleLinks.length === 0)) {
    lines.push("_No stale links._");
  } else {
    for (const link of staleLinks) {
      lines.push(`- ${link}`);
    }
  }

  lines.push("");
  return redactLocalPaths(lines.join("\n"));
}
