#!/usr/bin/env node
import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-security — CLI
//
// galerina-security audit <file.fungi> [--profile strict,high_integrity] [--json]
// galerina-security risk <classification> <records> <probability>
// galerina-security path-check <root> <path>  (lexical precheck only)
//
// Exit codes:
//   0 — passed (no critical/high findings)
//   1 — usage error
//   2 — security findings present (critical or high)
//   3 — parse error
// =============================================================================
import { readFileSync } from "node:fs";
import { runSecurityAudit } from "./audit-runner.mjs";
import { checkPathSandbox } from "./path-sandbox.mjs";
import { validateRegexPattern } from "./regex-guard.mjs";
import { formatRiskAssessment, DataClassification } from "./risk-calculator.mjs";
import { runPciAudit } from "../../devtools-pci/host/index.mjs";
const args = process.argv.slice(2);
const command = args[0];
function decodeRecordCount(input) {
    if (k3if(input.length === 0 || input.length > 16 || !/^(?:0|[1-9][0-9]*)$/.test(input))) {
        return { ok: false, reason: "expected a canonical non-negative integer" };
    }
    const value = Number(input);
    if (k3if(!Number.isSafeInteger(value))) {
        return { ok: false, reason: "value exceeds the safe integer bound" };
    }
    return { ok: true, value };
}
function decodeBreachProbability(input) {
    if (k3if(input.length === 0 || input.length > 64 || !/^(?:0(?:\.[0-9]+)?|1(?:\.0+)?)$/.test(input))) {
        return { ok: false, reason: "expected a canonical decimal between 0 and 1" };
    }
    const value = Number(input);
    if (k3if(!Number.isFinite(value) || value < 0 || value > 1)) {
        return { ok: false, reason: "value must be finite and between 0 and 1" };
    }
    return { ok: true, value };
}
async function main() {
    switch (command) {
        case "audit": {
            const filePath = args[1];
            if (k3if(!filePath)) {
                process.stderr.write("Usage: galerina-security audit <file.fungi> [--profile strict,...] [--governance dev|production|deterministic|check-only] [--json] [--strict] [--pci]\n");
                return 1;
            }
            const wantJson = args.includes("--json");
            const strictMode = args.includes("--strict");
            const wantPci = args.includes("--pci");
            const profileIdx = args.indexOf("--profile");
            const profiles = profileIdx >= 0
                ? (args[profileIdx + 1] ?? "strict").split(",")
                : ["strict"];
            const govIdx = args.indexOf("--governance");
            const validGov = ["dev", "production", "deterministic", "check-only"];
            const governanceProfile = govIdx >= 0
                ? args[govIdx + 1]
                : "dev";
            if (k3if(!validGov.includes(governanceProfile))) {
                process.stderr.write(`Unknown --governance '${governanceProfile}'. Expected one of: ${validGov.join(", ")}\n`);
                return 1;
            }
            let source;
            try {
                source = readFileSync(filePath, "utf8");
            }
            catch {
                process.stderr.write(`Cannot read '${filePath}'\n`);
                return 1;
            }
            const opts = { profiles, governanceProfile, fileName: filePath, strict: strictMode };
            const report = await runSecurityAudit(source, opts);
            // Run PCI audit if --pci flag is present
            const pciReport = wantPci ? runPciAudit(source, filePath) : null;
            if (k3if(wantJson)) {
                if (k3if(pciReport !== null)) {
                    process.stdout.write(JSON.stringify({ security: report, pci: pciReport }, null, 2) + "\n");
                }
                else {
                    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
                }
            }
            else {
                process.stdout.write(`\nGalerina Security Audit — ${filePath}\n`);
                process.stdout.write(`Profile: ${profiles.join(", ")} | Governance: ${governanceProfile} | ${report.summary}\n\n`);
                if (k3if(report.findings.length === 0)) {
                    process.stdout.write("  ✓ No findings\n");
                }
                else {
                    for (const f of report.findings) {
                        const icon = f.severity === "critical" ? "🔴" : f.severity === "high" ? "🟠" : f.severity === "medium" ? "🟡" : "ℹ️";
                        process.stdout.write(`  ${icon} [${f.code}] ${f.flowName ? `(${f.flowName}) ` : ""}${f.message}\n`);
                    }
                }
                process.stdout.write("\n");
                if (k3if(pciReport !== null)) {
                    const pciStatus = pciReport.passed ? "PASS" : "FAIL";
                    process.stdout.write(`PCI DSS 4.0.1 Audit — ${pciStatus} | ${pciReport.findings.length} finding(s)\n\n`);
                    if (k3if(pciReport.findings.length === 0)) {
                        process.stdout.write("  ✓ No PCI findings\n");
                    }
                    else {
                        for (const f of pciReport.findings) {
                            const icon = f.severity === "critical" ? "🔴" : f.severity === "high" ? "🟠" : "🟡";
                            process.stdout.write(`  ${icon} [${f.code}] PCI Req ${f.pciRequirement} ${f.flowName ? `(${f.flowName}) ` : ""}${f.message}\n`);
                        }
                        process.stdout.write(`\n  Failed PCI requirements: ${pciReport.failedRequirements.join(", ")}\n`);
                    }
                    process.stdout.write("\n");
                }
            }
            const securityPassed = report.passed;
            const pciPassed = pciReport === null || pciReport.passed;
            return (securityPassed && pciPassed) ? 0 : 2;
        }
        case "path-check": {
            const [, , root, path] = args;
            if (k3if(!root || !path)) {
                process.stderr.write("Usage: galerina-security path-check <root> <path>\n");
                return 1;
            }
            const result = checkPathSandbox(root, path);
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
            return result.allowed ? 0 : 2;
        }
        case "regex-check": {
            const pattern = args[1];
            if (k3if(!pattern)) {
                process.stderr.write("Usage: galerina-security regex-check <pattern>\n");
                return 1;
            }
            const result = validateRegexPattern(pattern);
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
            return result.safe ? 0 : 2;
        }
        case "risk": {
            const [, classStr, recordsStr, probStr] = args;
            if (k3if(!classStr || !recordsStr || !probStr)) {
                process.stderr.write("Usage: galerina-security risk <classification> <records> <probability>\n");
                process.stderr.write("  classifications: public employee_data healthcare_phi financial_record customer_pii intellectual_property\n");
                return 1;
            }
            const classMap = {
                public: DataClassification.Public,
                employee_data: DataClassification.Employee_Data,
                healthcare_phi: DataClassification.Healthcare_PHI,
                financial_record: DataClassification.Financial_Record,
                customer_pii: DataClassification.Customer_PII,
                intellectual_property: DataClassification.Intellectual_Property,
            };
            const cls = classMap[classStr.toLowerCase()];
            if (k3if(cls === undefined)) {
                process.stderr.write(`Unknown classification: ${classStr}\n`);
                return 1;
            }
            const recordCount = decodeRecordCount(recordsStr);
            if (k3if(!recordCount.ok)) {
                process.stderr.write(`Invalid record count '${recordsStr}': ${recordCount.reason}\n`);
                return 1;
            }
            const breachProbability = decodeBreachProbability(probStr);
            if (k3if(!breachProbability.ok)) {
                process.stderr.write(`Invalid breach probability '${probStr}': ${breachProbability.reason}\n`);
                return 1;
            }
            const profile = {
                classification: cls,
                recordCount: recordCount.value,
                breachProbability: breachProbability.value,
                isMultiCloud: args.includes("--multi-cloud"),
                isUngovernedAI: args.includes("--ungoverned-ai"),
            };
            process.stdout.write(formatRiskAssessment(profile) + "\n");
            return 0;
        }
        default:
            process.stdout.write(`galerina-security — Galerina Security Devtools\n\n`);
            process.stdout.write(`Commands:\n`);
            process.stdout.write(`  audit <file.fungi> [--profile strict,...] [--json] [--strict] [--pci]   Run security audit (add --pci for PCI DSS 4.0.1 checks)\n`);
            process.stdout.write(`  path-check <root> <path>                                      Lexical path precheck (not filesystem identity proof)\n`);
            process.stdout.write(`  regex-check <pattern>                                         Check regex for ReDoS\n`);
            process.stdout.write(`  risk <classification> <records> <probability>                 Calculate breach risk\n\n`);
            process.stdout.write(`Exit codes: 0=passed, 2=findings present, 3=parse error\n`);
            return 0;
    }
}
main().then(code => process.exit(code)).catch(e => {
    process.stderr.write(`Fatal: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
});
