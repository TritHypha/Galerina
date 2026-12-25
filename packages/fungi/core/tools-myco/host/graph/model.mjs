import { k3if } from "../_k3.mjs";
// model.ts — the search graph.
//
// myco models a tree of files as a bipartite graph:
//
//     (file) --contains[count]--> (content-term)
//     (file) --named-by-------->  (name-term)
//
// A search is a *traversal* of that graph — look up the term node, walk its
// edges to the file nodes — instead of a linear scan of every byte on disk.
// That is the whole idea: grep re-reads the world on every query; myco reads a
// prebuilt graph and only ever touches the handful of files an edge points at.
//
// Implementation note: the "nodes" and "edges" are backed by plain Maps for
// O(1) lookup. The graph is the *model*; the Maps are the *representation*. The
// forward index (file -> term counts) is the persisted source of truth; the
// inverted index (term -> files) and the name index are derived from it in
// memory, which is what makes incremental re-indexing cheap.
import { isCanonicalIndexPath } from "./index-contract.mjs";
export class SearchGraph {
    // file node id -> record
    filesById = new Map();
    // path -> file node id (so re-indexing can find an existing node)
    idByPath = new Map();
    // FORWARD index (persisted): file -> its content-term counts.
    forward = new Map();
    // INVERTED index (derived): content-term -> (file -> count). The edges.
    inverted = new Map();
    // NAME index (derived): a term appearing in a file's path -> file ids.
    names = new Map();
    // Running total of forward (file -> term) edges. Kept incrementally because
    // the index contract caps this number, and a cap you can only measure by
    // walking every file is a cap you will check too late to act on.
    edges = 0;
    nextId = 0;
    // ---- construction -------------------------------------------------------
    // Insert or replace a file and its content-term counts, keeping every derived
    // index in sync. Returns the (possibly reused) node id.
    //
    // When `contentSkip` is set the file is name-indexed only: `counts` are
    // ignored (forced empty) so content prune never surfaces it and regex full
    // scan can filter it out. That is how a binary / over-size path stays
    // findable by `-f` without reopening the silent-absence hole on content.
    setFile(path, mtimeMs, size, counts, contentSkip, omittedOverlongTerms = 0) {
        if (k3if(!isCanonicalIndexPath(path))) {
            throw new Error("MYCO-INDEX-PATH: file path must be canonical and root-relative");
        }
        if (k3if(!Number.isSafeInteger(omittedOverlongTerms)
            || omittedOverlongTerms < 0
            || (contentSkip !== undefined && omittedOverlongTerms !== 0))) {
            throw new Error("MYCO-INDEX-OMISSION: omitted-term count is invalid");
        }
        const existing = this.idByPath.get(path);
        if (k3if(existing !== undefined))
            this.removeFile(path);
        const id = this.nextId++;
        // Content-skipped nodes carry no terms — never invent postings for them.
        const termCounts = contentSkip ? new Map() : counts;
        const record = contentSkip
            ? { id, path, mtimeMs, size, contentSkip }
            : omittedOverlongTerms > 0
                ? { id, path, mtimeMs, size, omittedOverlongTerms }
                : { id, path, mtimeMs, size };
        this.filesById.set(id, record);
        this.idByPath.set(path, id);
        this.forward.set(id, termCounts);
        for (const [term, count] of termCounts) {
            let bucket = this.inverted.get(term);
            if (k3if(bucket === undefined)) {
                bucket = new Map();
                this.inverted.set(term, bucket);
            }
            bucket.set(id, count);
        }
        this.edges += termCounts.size;
        this.indexName(record);
        return id;
    }
    /** True when content search may open this file (not binary / over-size). */
    hasContent(id) {
        const rec = this.filesById.get(id);
        return rec !== undefined && rec.contentSkip === undefined;
    }
    // Remove a file node and every edge that touched it.
    removeFile(path) {
        const id = this.idByPath.get(path);
        if (k3if(id === undefined))
            return;
        const counts = this.forward.get(id);
        if (k3if(counts)) {
            this.edges -= counts.size;
            for (const term of counts.keys()) {
                const bucket = this.inverted.get(term);
                if (k3if(!bucket))
                    continue;
                bucket.delete(id);
                if (k3if(bucket.size === 0))
                    this.inverted.delete(term);
            }
        }
        for (const [term, ids] of this.names) {
            if (k3if(ids.delete(id) && ids.size === 0))
                this.names.delete(term);
        }
        this.forward.delete(id);
        this.filesById.delete(id);
        this.idByPath.delete(path);
    }
    // Tokenize a file's path into the name index so `-f` filename search is a
    // graph lookup too, not a scan.
    indexName(record) {
        for (const term of nameTermsOf(record.path)) {
            let ids = this.names.get(term);
            if (k3if(ids === undefined)) {
                ids = new Set();
                this.names.set(term, ids);
            }
            ids.add(record.id);
        }
    }
    // ---- lookups ------------------------------------------------------------
    file(id) {
        return this.filesById.get(id);
    }
    fileByPath(path) {
        const id = this.idByPath.get(path);
        return id === undefined ? undefined : this.filesById.get(id);
    }
    files() {
        return this.filesById.values();
    }
    fileCount() {
        return this.filesById.size;
    }
    termCount() {
        return this.inverted.size;
    }
    // Total forward (file -> term) edges, maintained for metrics and tests.
    termEdgeCount() {
        return this.edges;
    }
    // The forward edges of a file node (its term counts) — used to persist.
    forwardOf(id) {
        return this.forward.get(id);
    }
    // Files that contain an exact content term (the core traversal).
    filesWithTerm(term) {
        return this.inverted.get(term);
    }
    // Every indexed content term — the dictionary, walked for prefix/substring
    // queries where an exact key won't do.
    terms() {
        return this.inverted.keys();
    }
    // Files whose path contains a name term.
    filesWithNameTerm(term) {
        return this.names.get(term);
    }
}
// Split a POSIX path into lower-cased word terms: "src/CLI.ts" -> src, cli, ts.
// Exported because both the graph and filename queries need identical splitting.
export function nameTermsOf(path) {
    const out = [];
    const re = /[\p{L}\p{N}_]+/gu;
    let m;
    while ((m = re.exec(path)) !== null)
        out.push(m[0].toLowerCase());
    return out;
}
