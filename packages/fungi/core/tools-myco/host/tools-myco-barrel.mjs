// index.ts — the myco library surface.
//
// Everything a programmatic consumer needs to build an index and query it,
// without touching the CLI. The CLI (cli.ts) is a thin layer over exactly this.
export { SearchGraph, nameTermsOf } from "./graph/model.mjs";
export { loadGraph, saveGraph, INDEX_DIR, INDEX_FILE } from "./graph/store.mjs";
export { buildIndex, DEFAULT_INDEX_OPTIONS, } from "./ingest/indexer.mjs";
export { countTerms } from "./ingest/tokenize.mjs";
export { walk } from "./ingest/walk.mjs";
export { search, searchFile, isError, detectRegexIntent } from "./query/search.mjs";
// Scoping (`--in`). Exported because the CLI is meant to be a thin layer over this
// surface — a flag that exists only in cli.ts would make that claim false, and a
// programmatic consumer would have to re-implement the glob rules to match.
export { buildPathFilter, applyPathFilter } from "./query/path-filter.mjs";
export const VERSION = "0.2.2";
