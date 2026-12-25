// =============================================================================
// @galerina/devtools-naming — Public API
// =============================================================================
// Core naming checker (low-level AST-based API)
export { checkNaming, } from "./naming-checker.mjs";
// High-level runner (parse + check + report)
export { runNamingAudit, } from "./naming-runner.mjs";
/** Package version — used for audit report metadata. */
export const DEVTOOLS_NAMING_VERSION = "0.1.0";
