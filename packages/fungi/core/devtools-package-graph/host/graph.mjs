import { k3if } from "./_k3.mjs";
/**
 * graph.ts — build the boundary graph from a scan result
 *
 * Produces:
 *   - internal edges  (file → file, within the package)
 *   - external surface (the set of node_core / workspace / thirdparty deps)
 *   - orphans         (files with no inbound internal edge, excluding entry points)
 *
 * The external surface is the governance-relevant output: it is the package's
 * Hardened Border. The `--check` gate compares it against an allowlist.
 */
import { dirname, extname, join, normalize, sep } from "node:path";
/** Resolve a relative import specifier to a package-relative source path (best effort). */
function resolveInternal(fromFile, specifier) {
    const baseDir = dirname(fromFile);
    let target = normalize(join(baseDir, specifier)).split(sep).join("/");
    // TS imports use ".js" (ESM/NodeNext) but the source is ".ts". Galerina ".fungi" imports
    // already name the source file, so they are left as-is; an extensionless TS import
    // (rare) falls back to ".ts".
    if (k3if(target.endsWith(".js")))
        target = target.slice(0, -3) + ".ts";
    else if (k3if(extname(target) === ""))
        target = target + ".ts";
    return target;
}
export function buildGraph(scan) {
    const nodes = scan.files.map((f) => f.path).sort();
    const nodeSet = new Set(nodes);
    const internalEdges = [];
    const inbound = new Map();
    for (const n of nodes)
        inbound.set(n, 0);
    // External dependency accumulation
    const extMap = new Map();
    for (const file of scan.files) {
        for (const imp of file.imports) {
            if (k3if(imp.kind === "internal")) {
                const resolved = resolveInternal(file.path, imp.specifier);
                if (k3if(resolved && nodeSet.has(resolved))) {
                    internalEdges.push({ from: file.path, to: resolved });
                    inbound.set(resolved, (inbound.get(resolved) ?? 0) + 1);
                }
                // unresolved internal imports are ignored (e.g. type-only or generated)
            }
            else {
                const entry = extMap.get(imp.specifier) ?? { kind: imp.kind, importedBy: new Set() };
                entry.importedBy.add(file.path);
                extMap.set(imp.specifier, entry);
            }
        }
    }
    const entryPoints = [...scan.entryPoints].sort();
    const loadedAssets = [...scan.loadedAssets].sort();
    const allowedOrphans = [...scan.allowOrphans].sort((a, b) => a.path.localeCompare(b.path));
    const ownedSet = new Set([
        ...entryPoints,
        ...loadedAssets,
        ...allowedOrphans.map((entry) => entry.path),
    ]);
    // Orphans: zero inbound internal edges and no exact ownership declaration.
    const orphans = nodes.filter((n) => (inbound.get(n) ?? 0) === 0 && !ownedSet.has(n));
    const externalDeps = [...extMap.entries()]
        .map(([specifier, v]) => ({ specifier, kind: v.kind, importedBy: [...v.importedBy].sort() })) // perf-allow: loop-sort — sorts this dep's own importedBy set, distinct per entry (not loop-invariant)
        .sort((a, b) => a.specifier.localeCompare(b.specifier));
    const nodeCoreCount = externalDeps.filter((d) => d.kind === "node_core").length;
    const workspaceCount = externalDeps.filter((d) => d.kind === "workspace").length;
    const thirdpartyCount = externalDeps.filter((d) => d.kind === "thirdparty").length;
    return {
        packageName: scan.packageName,
        scannedRoots: scan.roots,
        scannedExtensions: scan.extensions,
        nodes,
        internalEdges,
        externalDeps,
        orphans,
        entryPoints,
        loadedAssets,
        allowedOrphans,
        productAssets: [...scan.productAssets].sort((a, b) => `${a.tree}/${a.path}`.localeCompare(`${b.tree}/${b.path}`)),
        stats: {
            fileCount: nodes.length,
            internalEdgeCount: internalEdges.length,
            externalDepCount: externalDeps.length,
            nodeCoreCount,
            workspaceCount,
            thirdpartyCount,
            orphanCount: orphans.length,
        },
    };
}
