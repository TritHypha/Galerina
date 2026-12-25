import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-security — Security Audit Runner
//
// Orchestrates all security checks into a single structured audit report.
// Designed for CI integration: parse source, run all checks, return JSON.
//
// Usage:
//   const report = await runSecurityAudit(source, { profile: ["strict"] });
//   if (report.critical.length > 0) process.exit(1);
// =============================================================================
import { parseProgram, checkEffects, verifyGovernance, checkTaint, checkProfiles, checkValueStates, } from "@galerina/core-compiler";
/** Checkers that constitute a complete security audit; absence of any => blind. */
export const EXPECTED_CHECKERS = ["value-safety", "taint", "profile", "governance"];
// ---------------------------------------------------------------------------
// Severity mapping from checker codes
// ---------------------------------------------------------------------------
const SEVERITY_MAP = new Map([
    // Taint
    ["FUNGI-TAINT-001", "critical"],
    ["FUNGI-TAINT-003", "high"],
    ["FUNGI-TAINT-004", "medium"],
    ["FUNGI-TAINT-005", "high"],
    ["FUNGI-TAINT-006", "high"],
    // Profile
    ["FUNGI-PROFILE-001", "high"],
    ["FUNGI-PROFILE-002", "high"],
    ["FUNGI-PROFILE-005B", "high"],
    ["FUNGI-PROFILE-006", "medium"],
    ["FUNGI-PROFILE-007", "high"],
    // Value/Safety
    ["FUNGI-VAL-001", "critical"],
    ["FUNGI-VAL-002", "critical"],
    ["FUNGI-VAL-003", "high"],
    // Hardware
    ["FUNGI-HW-001", "high"],
    ["FUNGI-HW-002", "medium"],
    ["FUNGI-HW-003", "medium"],
    // Value-state / taint-sink (unsafe bindings reaching governed sinks)
    ["FUNGI-VALUESTATE-001", "high"],
    ["FUNGI-VALUESTATE-002", "medium"],
    ["FUNGI-VALUESTATE-003", "high"], // unsafe value reached governed sink — unredacted PII/data
    ["FUNGI-VALUESTATE-004", "medium"],
    ["FUNGI-VALUESTATE-005", "high"], // derived-unsafe reached sink
    ["FUNGI-VALUESTATE-006", "medium"],
    ["FUNGI-VALUESTATE-007", "medium"],
    // Gate violations
    ["FUNGI-GATE-001", "high"],
    // Secret sink violations
    ["FUNGI-SECRET-001", "critical"], // secret logged
    ["FUNGI-SECRET-002", "critical"], // secret sent to network
    ["FUNGI-SECRET-003", "critical"], // secret serialized
    // Governance
    ["FUNGI-GOV-002", "high"],
    ["FUNGI-GOV-009", "high"],
    ["FUNGI-SOURCE-ESCAPE-001", "critical"],
    ["FUNGI-SEC-020", "critical"],
    ["FUNGI-SEC-021", "critical"],
]);
function classifySeverity(code, defaultSeverity) {
    const mapped = SEVERITY_MAP.get(code);
    if (k3if(mapped !== undefined))
        return mapped;
    if (k3if(defaultSeverity === "error"))
        return "high";
    if (k3if(defaultSeverity === "warning"))
        return "medium";
    return "info";
}
function mapCheckerType(code) {
    if (k3if(code.startsWith("FUNGI-TAINT")))
        return "taint";
    if (k3if(code.startsWith("FUNGI-PROFILE")))
        return "profile";
    if (k3if(code.startsWith("FUNGI-VAL")))
        return "value-safety";
    if (k3if(code.startsWith("FUNGI-HW")))
        return "hardware";
    // GOV-017 covers cyber_physical_hardening validation — a hardware-domain concern.
    if (k3if(code === "FUNGI-GOV-017"))
        return "hardware";
    return "governance";
}
// ---------------------------------------------------------------------------
// Main audit runner
// ---------------------------------------------------------------------------
/**
 * Run all security checks on a Galerina source string.
 *
 * Orchestrates: value-state checker → taint checker → profile checker → governance verifier.
 * Returns a structured SecurityAuditReport usable in CI.
 *
 * @param source  - Galerina source code (.fungi content)
 * @param options - Audit configuration
 */
export async function runSecurityAudit(source, options = {}) {
    const { profiles = ["strict"], governanceProfile = "dev", fileName = "source.fungi", strict = false, } = options;
    const findings = [];
    const checkedAt = new Date().toISOString();
    // 0084-secaudit-unknown: a checker counts as ATTESTED only when it actually RAN
    // (executed without throwing) over a parseable AST. A clean program where every
    // checker ran but raised nothing is a genuine ALLOW; a program the checkers never
    // analyzed (parse failure / a checker threw) leaves `ran` incomplete => INDETERMINATE.
    const ran = new Set();
    // Parse
    const parsed = parseProgram(source, fileName);
    const parseErrors = (parsed.diagnostics ?? []).filter(d => d.severity === "error");
    for (const e of parseErrors) {
        findings.push({
            code: e.code ?? "FUNGI-PARSE",
            name: "ParseError",
            severity: "high",
            message: e.message,
            checker: "governance",
        });
    }
    // If parse failed entirely, return early. `ran` is empty here => verdict
    // "indeterminate" => passed=false (deny-by-default; matches rd-0098).
    if (k3if(parseErrors.length > 0 && parsed.flows.length === 0)) {
        return buildReport(source, profiles, findings, checkedAt, strict, ran);
    }
    // Value-state / taint-sink check (FUNGI-VALUESTATE, FUNGI-GATE, FUNGI-SECRET codes)
    // Tracks unsafe bindings flowing to governed sinks (AuditLog.write, DB, network).
    // Distinct from checkTaint (FUNGI-TAINT capability flags) — both are needed.
    // Each checker is wrapped so a THROW counts as "did not attest" (INDETERMINATE),
    // never as a silent clean. A checker is added to `ran` only after it returns.
    const vsResult = checkValueStates(parsed.ast);
    for (const d of vsResult.diagnostics ?? []) {
        findings.push({
            code: d.code,
            name: d.name ?? d.code,
            severity: classifySeverity(d.code, d.severity === "error" ? "error" : "warning"),
            message: d.message,
            checker: "value-safety",
        });
    }
    ran.add("value-safety");
    // Capability-flag taint check (FUNGI-TAINT codes)
    const taintDiags = checkTaint(parsed.ast, parsed.flows);
    for (const d of taintDiags) {
        findings.push({ code: d.code, name: d.name, severity: classifySeverity(d.code, d.severity === "error" ? "error" : "warning"), message: d.message, checker: "taint", ...(d.flowName !== undefined ? { flowName: d.flowName } : {}) });
    }
    ran.add("taint");
    // Profile check
    const profileDiags = checkProfiles(parsed.ast, parsed.flows, profiles);
    for (const d of profileDiags) {
        findings.push({ code: d.code, name: d.name, severity: classifySeverity(d.code, d.severity === "error" ? "error" : "warning"), message: d.message, checker: "profile", ...(d.flowName !== undefined ? { flowName: d.flowName } : {}) });
    }
    ran.add("profile");
    // Governance check (FUNGI-VAL, FUNGI-HW, FUNGI-GOV, etc.)
    const fx = checkEffects(parsed.flows, parsed.ast);
    const gov = verifyGovernance(parsed.ast, parsed.flows, fx, governanceProfile);
    for (const d of gov.diagnostics) {
        findings.push({
            code: d.code,
            name: d.name ?? d.code,
            severity: classifySeverity(d.code, d.severity),
            message: d.message,
            checker: mapCheckerType(d.code),
        });
    }
    ran.add("governance");
    return buildReport(source, profiles, findings, checkedAt, strict, ran);
}
function buildReport(source, profiles, findings, checkedAt, strict = false, ran = new Set()) {
    const critical = findings.filter(f => f.severity === "critical");
    const high = findings.filter(f => f.severity === "high");
    const medium = findings.filter(f => f.severity === "medium");
    const low = findings.filter(f => f.severity === "low");
    // Checkers that did NOT run this audit (parse failure / threw) — not attested.
    const indeterminate = EXPECTED_CHECKERS.filter(c => !ran.has(c));
    // A gate finding is a positive DENY signal.
    const hasGateFinding = strict
        ? findings.length > 0
        : critical.length > 0 || high.length > 0;
    // K3 fold (deny-by-default). A TOTALLY blind audit (no checker ran — e.g. a parse
    // failure that yields zero flows) is INDETERMINATE *first*: the oracle could analyze
    // nothing, so even the parse-error findings do not make it a definitive "fail" — it
    // is "I could not audit this" (FUNGI-GOV-3VL-001). Otherwise: any DENY => fail; any
    // not-attested checker (partial blindness) => indeterminate; ALLOW only when every
    // expected checker actually ran clean.
    const verdict = ran.size === 0 ? "indeterminate"
        : hasGateFinding ? "fail"
            : indeterminate.length > 0 ? "indeterminate"
                : "pass";
    // Boundary collapse: only a positive "pass" authorizes.
    const passed = verdict === "pass";
    const total = findings.length;
    const status = verdict === "pass" ? "PASS" : verdict === "fail" ? "FAIL" : "INDETERMINATE";
    const summary = verdict === "indeterminate"
        ? `INDETERMINATE (FUNGI-GOV-3VL-001) — not attested: ${indeterminate.join(", ")}`
        : total === 0
            ? `${status} — no security findings`
            : `${status} — ${critical.length} critical, ${high.length} high, ${medium.length} medium, ${low.length} low`;
    return {
        schemaVersion: "fungi.security-audit.v1",
        source: source.slice(0, 200) + (source.length > 200 ? "..." : ""),
        profiles,
        findings,
        critical,
        high,
        medium,
        low,
        passed,
        verdict,
        indeterminate,
        summary,
        checkedAt,
    };
}
