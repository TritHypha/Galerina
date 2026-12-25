// =============================================================================
// @galerina/devtools-security — Public API
// =============================================================================
// Core audit runner
export { runSecurityAudit } from "./audit-runner.mjs";
// Path sandbox
export { checkPathSandbox, isPathEscape, PATH_SANDBOX_TEST_VECTORS } from "./path-sandbox.mjs";
// Regex ReDoS guard
export { validateRegexPattern, safeCompileRegex, REDOS_TEST_VECTORS } from "./regex-guard.mjs";
// Secret / credential detection
export { checkKeyValueForSecret, checkMetadataForSecrets, redactMetadata } from "./secret-checker.mjs";
// Risk calculator
export { assessRisk, formatRiskAssessment, DataClassification } from "./risk-calculator.mjs";
// Test helpers
export { SecurityTestHelper, createStrictHelper, createAerospaceHelper } from "./test-helpers.mjs";
/** Package version — used for audit report metadata. */
export const DEVTOOLS_SECURITY_VERSION = "0.1.0";
