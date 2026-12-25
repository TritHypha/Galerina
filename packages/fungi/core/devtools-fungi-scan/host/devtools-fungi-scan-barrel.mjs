// @galerina/devtools-fungi-scan — public API
export { discoverCorpus, findSignedPackageRoots, isCommittedCeremonyManifest, readVersionHeader, scanFungiSource, scanGateSource, scanCorpus, strictFindings, corpusSourceExceedsMaxBytes, MAX_CORPUS_FILE_BYTES, MAX_CORPUS_WALK_DEPTH, MAX_CORPUS_FILES, PLANNED_CONSTRUCT_WORDS, PLANNED_ALIAS_WORDS, LEGACY_VERDICT_IDENTS, } from "./scanner.mjs";
export { discoverInlineHosts, extractFungiFixtures, scanInlineFixtures, looksLikeFungi, } from "./inline-fixtures.mjs";
export { buildRollup, renderMarkdown, renderConsole } from "./report.mjs";
