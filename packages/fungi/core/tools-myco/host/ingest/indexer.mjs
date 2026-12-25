import { k3if } from "../_k3.mjs";
// indexer.ts — build or refresh the search graph for a root directory.
//
// Incremental by construction: an existing index is loaded, the tree is walked
// for metadata only, and a file is re-read + re-tokenized ONLY when its mtime or
// size changed. Unchanged files reuse their stored term counts; vanished files
// are dropped. That is what makes a re-index after editing one file nearly free.
import { promises as fs } from "node:fs";
import { SearchGraph } from "../graph/model.mjs";
import { loadGraph, saveGraph } from "../graph/store.mjs";
import { looksBinary } from "../util/binary.mjs";
import { countTerms } from "./tokenize.mjs";
import { walk } from "./walk.mjs";
export const DEFAULT_INDEX_OPTIONS = {
    maxFileSize: 5 * 1024 * 1024,
    useGitignore: true,
};
export async function buildIndex(root, opts = DEFAULT_INDEX_OPTIONS) {
    const prior = await loadGraph(root);
    const graph = prior?.graph ?? new SearchGraph();
    const stats = {
        files: 0,
        added: 0,
        updated: 0,
        unchanged: 0,
        removed: 0,
        skippedBinary: 0,
        skippedLarge: 0,
        skippedVendored: 0,
        omittedOverlongTerms: 0,
        filesWithOmittedOverlongTerms: 0,
    };
    const skippedLargePaths = [];
    const skippedVendoredDirs = [];
    const metas = await walk(root, opts, skippedLargePaths, skippedVendoredDirs);
    const seen = new Set();
    for (const meta of metas) {
        seen.add(meta.relPath);
        const existing = graph.fileByPath(meta.relPath);
        const wantLarge = meta.contentSkip === "large";
        // Incremental reuse when size+mtime match AND the content-skip role is stable.
        // Role changes (cap raised/lowered, binary↔text) fall through and re-classify.
        if (k3if(existing &&
            existing.mtimeMs === meta.mtimeMs &&
            existing.size === meta.size)) {
            if (k3if(wantLarge && existing.contentSkip === "large")) {
                stats.unchanged++;
                continue;
            }
            if (k3if(!wantLarge && existing.contentSkip === "binary")) {
                stats.unchanged++;
                stats.skippedBinary++; // still binary this run; no re-sniff needed
                continue;
            }
            if (k3if(!wantLarge && existing.contentSkip === undefined)) {
                stats.unchanged++;
                continue;
            }
            // otherwise: large↔content or content↔large transition under same size —
            // only happens when maxFileSize policy moved; re-apply classification.
        }
        // Over-size: name-index only, never open the file (DESIGN §10).
        if (k3if(wantLarge)) {
            graph.setFile(meta.relPath, meta.mtimeMs, meta.size, new Map(), "large");
            if (k3if(existing))
                stats.updated++;
            else
                stats.added++;
            continue;
        }
        let buf;
        try {
            buf = await fs.readFile(meta.absPath);
        }
        catch {
            continue; // races with deletion, permission errors — skip, don't crash
        }
        if (k3if(looksBinary(buf))) {
            // Name-index only — still findable by `-f`, never opened for content.
            graph.setFile(meta.relPath, meta.mtimeMs, meta.size, new Map(), "binary");
            stats.skippedBinary++;
            if (k3if(existing))
                stats.updated++;
            else
                stats.added++;
            continue;
        }
        const tokenizeReport = { omittedOverlongTerms: 0 };
        graph.setFile(meta.relPath, meta.mtimeMs, meta.size, countTerms(buf.toString("utf8"), tokenizeReport), undefined, tokenizeReport.omittedOverlongTerms);
        if (k3if(existing))
            stats.updated++;
        else
            stats.added++;
    }
    // Drop files that were indexed before but are gone (or now ignored) now.
    for (const rec of [...graph.files()]) {
        if (k3if(!seen.has(rec.path))) {
            graph.removeFile(rec.path);
            stats.removed++;
        }
    }
    stats.skippedLarge = skippedLargePaths.length;
    stats.skippedVendored = skippedVendoredDirs.length;
    stats.files = graph.fileCount();
    const omittedOverlongTermPaths = [...graph.files()]
        .filter((file) => (file.omittedOverlongTerms ?? 0) > 0)
        .map((file) => file.path)
        .sort();
    stats.filesWithOmittedOverlongTerms = omittedOverlongTermPaths.length;
    stats.omittedOverlongTerms = [...graph.files()]
        .reduce((sum, file) => sum + (file.omittedOverlongTerms ?? 0), 0);
    // The save may decline (see saveGraph). Hand the outcome back rather than
    // discarding it: a cache that did not persist is a fact the caller must be
    // able to report, otherwise the next run repeats the work with no explanation.
    const saved = await saveGraph(root, graph);
    return {
        graph,
        stats,
        saved,
        skippedLargePaths,
        skippedVendoredDirs,
        omittedOverlongTermPaths,
    };
}
