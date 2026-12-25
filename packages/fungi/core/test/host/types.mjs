// @galerina/test — shared vocabulary for the consolidated Galerina test harness.
//
// One type model for the five check kinds a downstream app runs against a Galerina
// workspace: per-package `unit` suites, `e2e` end-to-end compile of example apps,
// `conformance` (the R6 Stage-A ≡ Stage-B parity gate), `fidelity` (the 0014
// tree-walker ≡ bytecode ≡ WASM differential), and the exact `slide` corpus.
//
// Every runner returns a CheckResult — never a bare boolean — so a caller can
// aggregate, render, or gate CI on it. Fail-closed is encoded in the shape: a
// result is only `ok` when the underlying tool exited 0; anything uncertain
// (missing target, timeout, signal kill) is `ok: false` with a non-zero exitCode.
export {};
