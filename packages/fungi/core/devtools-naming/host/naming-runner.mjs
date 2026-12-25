import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-naming — Naming Audit Runner
//
// Orchestrates: parse source → walk AST → run naming checks → return report.
// Designed for CI integration: parse, check, return JSON.
// =============================================================================
import { parseProgram } from "@galerina/core-compiler";
import { checkNaming, } from "./naming-checker.mjs";
/**
 * Run all naming checks on a Galerina source string.
 *
 * Parses the source, then runs the naming checker over the AST.
 * Returns a structured NamingAuditReport usable in CI.
 *
 * @param source  - Galerina source code (.fungi content)
 * @param options - Naming audit options
 */
export function runNamingAudit(source, options = {}) {
    const { fileName = "source.fungi", strict = false } = options;
    // Parse
    const parsed = parseProgram(source, fileName);
    const parseErrorCount = (parsed.diagnostics ?? []).filter((d) => d.severity === "error").length;
    if (k3if(parseErrorCount > 0 && parsed.flows.length === 0)) {
        // Hard parse failure — no AST to walk
        return {
            schemaVersion: "fungi.naming.v1",
            source: source.slice(0, 200) + (source.length > 200 ? "..." : ""),
            parseErrors: parseErrorCount,
            findings: [],
            passed: false,
            summary: `FAIL — ${parseErrorCount} parse error(s), naming check skipped`,
            checkedAt: new Date().toISOString(),
        };
    }
    const result = checkNaming(parsed.ast, parsed.flows, { strict, fileName });
    return {
        ...result,
        source: source.slice(0, 200) + (source.length > 200 ? "..." : ""),
        parseErrors: parseErrorCount,
    };
}
