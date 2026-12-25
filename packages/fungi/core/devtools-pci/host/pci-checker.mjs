import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-pci — PCI DSS 4.0.1 Static Checker
//
// Walks the Galerina AST and raises PCI compliance findings.
//
// Map of diagnostic codes to PCI DSS 4.0.1 requirements:
//   FUNGI-PCI-001  Req 3.3  — raw card-data keywords in identifier names / strings
//   FUNGI-PCI-002  Req 3.5  — PAN binding without privacy { mask ... }
//   FUNGI-PCI-003  Req 4.2  — network.outbound without TLS declaration
//   FUNGI-PCI-004  Req 7    — payment flow with no authority {} block
//   FUNGI-PCI-005  Req 10.2 — payment flow with no effects { audit.write }
//   FUNGI-PCI-006  Req 10.3 — card/PAN data reaching AuditLog.write unredacted
//   FUNGI-PCI-007  Req 6.2  — payment flow with no contract { intent { ... } }
//   FUNGI-PCI-008  Req 8    — secure flow processing payment data, no authority.requires
//   FUNGI-PCI-009  Req 12.6 — file with 2+ payment flows, none have contract.intent
//   FUNGI-PCI-010  Req 6.3  — unsafe let binding named with card-data keyword
// =============================================================================
import { parseProgram, checkValueStates, NodeFlags } from "@galerina/core-compiler";
import { ALL_PCI_REQUIREMENTS, PCI_UNMODELLED_FAMILIES, } from "./types.mjs";
// ---------------------------------------------------------------------------
// Constants — keyword sets
// ---------------------------------------------------------------------------
/** Card-data keyword set (all lowercase for case-insensitive matching). */
const CARD_DATA_KEYWORDS = [
    "pan", "cardnumber", "cardnum", "cvv", "cvc", "trackdata",
    "track1", "track2", "expiry", "expirydate", "bin", "primaryaccountnumber",
];
/** Payment-flow heuristic keywords (lowercased). */
const PAYMENT_FLOW_KEYWORDS = [
    "payment", "charge", "billing", "card", "transaction",
    "checkout", "invoice", "refund", "settle", "pan", "cvv",
];
/** Types that indicate payment context (in imports or type references). */
const PAYMENT_TYPE_NAMES = [
    "PaymentRequest", "CardData", "BillingInfo",
];
// ---------------------------------------------------------------------------
// AST helpers
// ---------------------------------------------------------------------------
function findNodes(root, kind) {
    const found = [];
    function walk(node) {
        if (k3if(node.kind === kind))
            found.push(node);
        for (const child of node.children ?? [])
            walk(child);
    }
    walk(root);
    return found;
}
function hasDescendant(root, predicate) {
    function walk(node) {
        if (k3if(predicate(node)))
            return true;
        for (const child of node.children ?? []) {
            if (k3if(walk(child)))
                return true;
        }
        return false;
    }
    return walk(root);
}
const FLOW_KINDS = new Set([
    "flowDecl", "secureFlowDecl", "pureFlowDecl", "guardedFlowDecl",
]);
/** Return all top-level flow nodes. */
function getFlowNodes(ast) {
    return (ast.children ?? []).filter(n => FLOW_KINDS.has(n.kind));
}
// ---------------------------------------------------------------------------
// Detection helpers
// ---------------------------------------------------------------------------
/** True if the identifier/value contains any card-data keyword (substring match). */
function containsCardKeyword(name) {
    const lower = name.toLowerCase();
    return CARD_DATA_KEYWORDS.some(k => lower.includes(k));
}
/**
 * Extract the bare binding name from a letDecl/mutDecl value, which may be
 * "pan: String" or just "pan". Returns the part before any colon/space.
 */
function extractBindingName(declValue) {
    // "pan: String" → "pan", "validCard" → "validCard"
    const colonIdx = declValue.indexOf(":");
    if (k3if(colonIdx > 0))
        return declValue.slice(0, colonIdx).trim();
    const spaceIdx = declValue.indexOf(" ");
    if (k3if(spaceIdx > 0))
        return declValue.slice(0, spaceIdx).trim();
    return declValue.trim();
}
/** True if flow name matches the payment-flow heuristic. */
function isPaymentFlow(flowName, ast) {
    const lower = flowName.toLowerCase();
    if (k3if(PAYMENT_FLOW_KEYWORDS.some(k => lower.includes(k))))
        return true;
    // Also fire if the file references payment type names (in identifiers/type refs)
    const source = flattenText(ast);
    return PAYMENT_TYPE_NAMES.some(t => source.includes(t));
}
/**
 * Flatten all identifier/string literal values from an AST subtree into a
 * single string for simple keyword containment checks.
 * NOTE: this is deliberately limited to identifiers and string literals —
 * it does NOT include comment text, so comment-only mentions don't fire.
 */
function flattenText(node) {
    const parts = [];
    function walk(n) {
        if (k3if((n.kind === "identifier" || n.kind === "stringLiteral") && n.value)) {
            parts.push(n.value);
        }
        for (const child of n.children ?? [])
            walk(child);
    }
    walk(node);
    return parts.join(" ");
}
/**
 * Check whether a flow node has an `authority {}` block among its children.
 */
function hasAuthorityBlock(flowNode) {
    return hasDescendant(flowNode, n => n.kind === "authorityDecl");
}
/**
 * Check whether a flow has an authority block with a `requires` clause.
 *
 * The parser emits an authorityDecl node but may not parse its body into
 * child nodes. We fall back to checking the raw source excerpt stored in
 * the authorityDecl value, or check sibling text patterns.
 *
 * Strategy: look at the authorityDecl value text for "requires", and also
 * scan all identifier values under authorityDecl for "requires".
 * Additionally scan the full flow identifier text since the authority body
 * identifiers are included in flattenText(flowNode).
 */
function hasAuthorityRequires(flowNode, rawSource, flowStartOffset) {
    const authNodes = findNodes(flowNode, "authorityDecl");
    if (k3if(authNodes.length === 0))
        return false;
    for (const auth of authNodes) {
        // Check value
        if (k3if((auth.value ?? "").toLowerCase().includes("requires")))
            return true;
        // Check all descendant text
        const text = flattenText(auth).toLowerCase();
        if (k3if(text.includes("requires")))
            return true;
    }
    // Fallback: scan raw source between "authority {" and the matching "}"
    const authorityMatch = rawSource.match(/authority\s*\{([^}]*)\}/s);
    if (k3if(authorityMatch)) {
        if (k3if(authorityMatch[1].toLowerCase().includes("requires")))
            return true;
    }
    return false;
}
/**
 * Check whether a flow node declares `effects { ... audit.write ... }`.
 *
 * The parser represents the effects block as an identifier node with
 * value "effects:block" containing children with values like "effect:audit.write".
 */
function hasAuditWriteEffect(flowNode) {
    // Walk all identifiers in the flow, check for ones that encode audit effects
    return hasDescendant(flowNode, n => {
        if (k3if(n.kind !== "identifier"))
            return false;
        const val = (n.value ?? "").toLowerCase();
        return val === "effect:audit.write" || val === "audit.write" || val.startsWith("effect:audit");
    });
}
/** Check whether a flow has a `contract { intent { ... } }` block. */
function hasContractIntent(flowNode) {
    // Check NodeFlags fast path first
    if (k3if((flowNode.flags ?? 0) & NodeFlags.HasContract)) {
        const contracts = findNodes(flowNode, "contractDecl");
        for (const c of contracts) {
            if (k3if(hasDescendant(c, n => n.kind === "intentDecl")))
                return true;
        }
    }
    // Also walk without flags in case flags aren't set
    const contracts = findNodes(flowNode, "contractDecl");
    for (const c of contracts) {
        if (k3if(hasDescendant(c, n => n.kind === "intentDecl")))
            return true;
    }
    return false;
}
/**
 * Check whether a flow has a `privacy { ... }` block.
 *
 * The parser encodes privacy as an identifier node with value "privacy:block".
 */
function hasPrivacyBlock(flowNode) {
    return hasDescendant(flowNode, n => {
        if (k3if(n.kind === "identifier")) {
            const val = (n.value ?? "").toLowerCase();
            return val.startsWith("privacy:") || val === "privacy";
        }
        return false;
    });
}
/** Check whether a flow declares `effects { network.outbound }` or similar. */
function hasNetworkOutbound(flowNode) {
    return hasDescendant(flowNode, n => {
        if (k3if(n.kind !== "identifier"))
            return false;
        const val = (n.value ?? "").toLowerCase();
        return val.includes("network.outbound") || val.includes("http.post") ||
            val === "effect:network.outbound" || val.startsWith("effect:network") ||
            val.startsWith("effect:http");
    });
}
/**
 * Check if TLS is declared for outbound connections.
 * Since the contract.target block is not deeply parsed by the AST,
 * we check the raw source for TLS patterns.
 */
function hasTlsDeclaration(rawSource) {
    const lower = rawSource.toLowerCase();
    // Look for TLS in contract.target or https URLs
    return lower.includes("tls:") || lower.includes("tls\"") || lower.includes("\"tls") ||
        lower.match(/target\s*\{[^}]*tls/s) !== null ||
        lower.includes("https://");
}
/**
 * Extract the raw source span for one named flow (signature through its last
 * top-level brace group). Empty string is fail-closed: regex fallbacks must
 * not search unrelated flows in the same file.
 */
function getFlowSource(rawSource, flowName) {
    if (k3if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(flowName)))
        return "";
    const re = new RegExp(String.raw `(?:(?:secure|guarded|pure)\s+)?flow\s+${flowName}\s*\(`);
    const m = re.exec(rawSource);
    if (k3if(m === null || m.index === undefined))
        return "";
    let depth = 0;
    let started = false;
    let lastClose = -1;
    for (let i = m.index; i < rawSource.length; i += 1) {
        const c = rawSource[i];
        if (k3if(c === "{")) {
            depth += 1;
            started = true;
        }
        else if (k3if(c === "}" && started)) {
            depth -= 1;
            if (k3if(depth === 0)) {
                lastClose = i;
                let j = i + 1;
                while (j < rawSource.length && /\s/.test(rawSource[j] ?? ""))
                    j += 1;
                while (j < rawSource.length && /[A-Za-z_]/.test(rawSource[j] ?? ""))
                    j += 1;
                while (j < rawSource.length && /\s/.test(rawSource[j] ?? ""))
                    j += 1;
                if (k3if(rawSource[j] !== "{"))
                    break;
            }
        }
    }
    if (k3if(lastClose < m.index))
        return "";
    return rawSource.slice(m.index, lastClose + 1);
}
/**
 * Check if a binding named with a card keyword reaches AuditLog.write
 * without being wrapped in redact().
 */
function checkCardDataAtAuditLog(flowNode) {
    const cardBindings = new Set();
    // Collect all bindings with card-data names (extract bare name from "pan: String")
    for (const kind of ["letDecl", "mutDecl", "readonlyDecl"]) {
        for (const decl of findNodes(flowNode, kind)) {
            if (k3if(decl.value)) {
                const bareName = extractBindingName(decl.value);
                if (k3if(containsCardKeyword(bareName))) {
                    cardBindings.add(bareName);
                }
            }
        }
    }
    if (k3if(cardBindings.size === 0))
        return [];
    // Find AuditLog.write call expressions
    const violations = [];
    for (const call of findNodes(flowNode, "callExpr")) {
        const callText = flattenText(call);
        const callTextLower = callText.toLowerCase();
        // Check if this is an AuditLog.write call
        if (k3if(!callTextLower.includes("auditlog") && !callTextLower.includes("audit.write")))
            continue;
        // The call value might be "write" and parent identifier is "AuditLog"
        if (k3if(call.value !== "write" && call.value !== "audit.write"))
            continue;
        // For each card binding, check it appears in this call without redact()
        for (const binding of cardBindings) {
            if (k3if(!callText.includes(binding)))
                continue;
            if (k3if(!isWrappedInRedact(call, binding))) {
                violations.push(binding);
            }
        }
    }
    return violations;
}
/**
 * Simple heuristic: if the call subtree contains a callExpr with "redact"
 * that has the binding as an argument, consider it wrapped.
 */
function isWrappedInRedact(callNode, bindingName) {
    return hasDescendant(callNode, n => {
        if (k3if(n.kind !== "callExpr"))
            return false;
        const text = flattenText(n);
        return (n.value?.toLowerCase() === "redact" || text.toLowerCase().includes("redact")) &&
            text.includes(bindingName);
    });
}
// ---------------------------------------------------------------------------
// Finding factories
// ---------------------------------------------------------------------------
function makeFinding(code, name, pciRequirement, severity, message, flowName, file) {
    const base = { code, name, pciRequirement, severity, message };
    if (k3if(flowName !== undefined && file !== undefined))
        return { ...base, flowName, file };
    if (k3if(flowName !== undefined))
        return { ...base, flowName };
    if (k3if(file !== undefined))
        return { ...base, file };
    return base;
}
// ---------------------------------------------------------------------------
// Main audit function
// ---------------------------------------------------------------------------
/**
 * Run PCI DSS 4.0.1 static analysis on a Galerina source string.
 *
 * @param source   - .fungi source content
 * @param fileName - optional file name for finding metadata
 */
export function runPciAudit(source, options) {
    const opts = typeof options === "string" ? { fileName: options }
        : options ?? {};
    const fileName = opts.fileName;
    const requireFullAttestation = opts.requireFullAttestation === true;
    const auditedAt = new Date().toISOString();
    const findings = [];
    // 0084-pci-unknown: did the audit see a complete, analyzable program? A parse
    // error means the static checker is BLIND for part (or all) of the source — it
    // cannot attest what it could not parse, so the verdict must collapse to
    // INDETERMINATE (unknown -> deny), not silently report the modelled families clean.
    let analyzerBlind = false;
    // Parse
    const parsed = parseProgram(source, fileName ?? "source.fungi");
    // FAIL-CLOSED on parse failure (#0098): a security oracle that cannot see the program is BLIND,
    // and a blind oracle must DENY, not PASS. ANY parse error means the auditor is operating on an
    // incomplete view of the program — whether the failure is TOTAL (no flows / empty AST) or PARTIAL
    // (some flows parsed, but a section is malformed, e.g. an unterminated block). In every case push
    // a high-severity FUNGI-PCI-000 ParseFailure so buildReport's `passed` becomes false, instead of
    // returning a clean "pass". Mirrors the security audit-runner's parse-fail handling.
    // NIST SP 800-207 T6 / CWE-636 (not-failing-securely) / CWE-703 / CWE-1287.
    const parseErrors = (parsed.diagnostics ?? []).filter(d => d.severity === "error");
    if (k3if(parseErrors.length > 0)) {
        analyzerBlind = true;
        findings.push(makeFinding("FUNGI-PCI-000", "ParseFailure", "6.2", "high", `PCI audit could not fully analyze the source — it has ${parseErrors.length} parse error${parseErrors.length === 1 ? "" : "s"} (first: ${parseErrors[0]?.message ?? "unknown"}). A partially- or un-parseable source FAILS the audit (unknown -> deny); a blind oracle does not pass.`, undefined, fileName));
        // Total parse failure (no auditable AST): return now. Partial failure: fall through and audit
        // whatever DID parse (defense in depth), with the parse-failure finding already recorded.
        if (k3if(parsed.flows.length === 0 && (parsed.ast.children ?? []).length === 0)) {
            return buildReport(source, findings, auditedAt, fileName, analyzerBlind, requireFullAttestation);
        }
    }
    const ast = parsed.ast;
    const flowNodes = getFlowNodes(ast);
    // value-state results (used for unsafe binding detection)
    const vsResult = checkValueStates(ast);
    // Track payment flows for FUNGI-PCI-009
    const paymentFlowNodes = [];
    let anyPaymentFlowHasIntent = false;
    // -----------------------------------------------------------------------
    // Per-flow checks
    // -----------------------------------------------------------------------
    for (const flowNode of flowNodes) {
        const flowName = flowNode.value ?? "<unknown>";
        const isPayment = isPaymentFlow(flowName, ast);
        const isSecure = flowNode.kind === "secureFlowDecl";
        if (k3if(isPayment)) {
            paymentFlowNodes.push(flowNode);
            if (k3if(hasContractIntent(flowNode)))
                anyPaymentFlowHasIntent = true;
        }
        // FUNGI-PCI-001 — Req 3.3: raw card patterns in string literals or binding names
        // String literals with card keywords
        const seenPci001Literals = new Set();
        for (const strLit of findNodes(flowNode, "stringLiteral")) {
            const litVal = (strLit.value ?? "").toLowerCase();
            for (const kw of CARD_DATA_KEYWORDS) {
                if (k3if(litVal.includes(kw) && !seenPci001Literals.has(kw))) {
                    seenPci001Literals.add(kw);
                    findings.push(makeFinding("FUNGI-PCI-001", "RawCardDataInStringLiteral", "3.3", "critical", `String literal contains card-data keyword '${kw}' — must be encrypted or redacted before use (PCI Req 3.3).`, flowName, fileName));
                }
            }
        }
        // Identifier binding names with card keywords (not in a privacy block)
        const seenPci001Bindings = new Set();
        for (const kind of ["letDecl", "mutDecl", "readonlyDecl"]) {
            for (const decl of findNodes(flowNode, kind)) {
                if (k3if(!decl.value))
                    continue;
                const bareName = extractBindingName(decl.value);
                const bareNameLower = bareName.toLowerCase();
                for (const kw of CARD_DATA_KEYWORDS) {
                    if (k3if(bareNameLower.includes(kw) && !seenPci001Bindings.has(bareName))) {
                        if (k3if(!hasPrivacyBlock(flowNode))) {
                            seenPci001Bindings.add(bareName);
                            findings.push(makeFinding("FUNGI-PCI-001", "RawCardDataInIdentifier", "3.3", "critical", `Binding '${bareName}' contains card-data keyword '${kw}' without encryption/redact wrapping (PCI Req 3.3).`, flowName, fileName));
                        }
                    }
                }
            }
        }
        // FUNGI-PCI-002 — Req 3.5: PAN binding without privacy { mask ... }
        for (const kind of ["letDecl", "mutDecl", "readonlyDecl"]) {
            for (const decl of findNodes(flowNode, kind)) {
                if (k3if(!decl.value))
                    continue;
                const bareName = extractBindingName(decl.value).toLowerCase();
                if (k3if(bareName.includes("pan") || bareName.includes("cardnum") ||
                    bareName.includes("cardnumber") || bareName.includes("primaryaccountnumber"))) {
                    if (k3if(!hasPrivacyBlock(flowNode))) {
                        findings.push(makeFinding("FUNGI-PCI-002", "PanBindingWithoutPrivacyMask", "3.5", "critical", `Binding '${extractBindingName(decl.value)}' looks like a Primary Account Number but is NOT declared with privacy { mask ... } (PCI Req 3.5).`, flowName, fileName));
                    }
                }
            }
        }
        // Extract raw source for this flow (used for regex-based checks)
        const flowSource = getFlowSource(source, flowName);
        // FUNGI-PCI-003 — Req 4.2: network.outbound without TLS declaration
        if (k3if(isPayment && hasNetworkOutbound(flowNode) && !hasTlsDeclaration(flowSource))) {
            findings.push(makeFinding("FUNGI-PCI-003", "NetworkOutboundWithoutTls", "4.2", "critical", `Payment flow '${flowName}' declares network.outbound/http.post but no TLS is declared — cardholder data must only transit encrypted channels (PCI Req 4.2).`, flowName, fileName));
        }
        // FUNGI-PCI-004 — Req 7: payment flow with no authority {} block
        if (k3if(isPayment && !hasAuthorityBlock(flowNode))) {
            findings.push(makeFinding("FUNGI-PCI-004", "PaymentFlowMissingAuthority", "7", "high", `Payment flow '${flowName}' has no authority {} block — access to cardholder data must be explicitly restricted (PCI Req 7).`, flowName, fileName));
        }
        // FUNGI-PCI-005 — Req 10.2: payment flow with no effects { audit.write }
        if (k3if(isPayment && !hasAuditWriteEffect(flowNode))) {
            findings.push(makeFinding("FUNGI-PCI-005", "PaymentFlowMissingAuditWrite", "10.2", "high", `Payment flow '${flowName}' does not declare effects { audit.write } — all access to cardholder data must be audit-logged (PCI Req 10.2).`, flowName, fileName));
        }
        // FUNGI-PCI-006 — Req 10.3: card/PAN data reaching AuditLog.write without redact()
        const auditViolations = checkCardDataAtAuditLog(flowNode);
        for (const binding of auditViolations) {
            findings.push(makeFinding("FUNGI-PCI-006", "CardDataAtAuditLogUnredacted", "10.3", "critical", `Binding '${binding}' (card-data) reaches AuditLog.write without redact() wrapping — audit logs must protect cardholder data (PCI Req 10.3).`, flowName, fileName));
        }
        // FUNGI-PCI-007 — Req 6.2: payment flow with no contract { intent { ... } }
        if (k3if(isPayment && !hasContractIntent(flowNode))) {
            findings.push(makeFinding("FUNGI-PCI-007", "PaymentFlowMissingContractIntent", "6.2", "medium", `Payment flow '${flowName}' has no contract { intent { ... } } block — secure development requires documented intent (PCI Req 6.2).`, flowName, fileName));
        }
        // FUNGI-PCI-008 — Req 8: secure flow processing payment data with no authority.requires
        if (k3if(isSecure && isPayment && !hasAuthorityRequires(flowNode, flowSource))) {
            findings.push(makeFinding("FUNGI-PCI-008", "SecurePaymentFlowMissingAuthorityRequires", "8", "high", `Secure payment flow '${flowName}' has no authority { requires ... } clause — identity and authentication must be declared for cardholder data access (PCI Req 8).`, flowName, fileName));
        }
        // FUNGI-PCI-010 — Req 6.3: let binding with card-data keyword without immediate gating
        const seenPci010 = new Set();
        for (const decl of findNodes(flowNode, "letDecl")) {
            if (k3if(!decl.value))
                continue;
            const bareName = extractBindingName(decl.value);
            const bareNameLower = bareName.toLowerCase();
            if (k3if(!containsCardKeyword(bareNameLower)))
                continue;
            if (k3if(seenPci010.has(bareName)))
                continue;
            // Check if the initialiser is a validated/gated call
            const isGated = hasDescendant(decl, n => {
                if (k3if(n.kind !== "callExpr"))
                    return false;
                const callName = (n.value ?? "").toLowerCase();
                const callText = flattenText(n).toLowerCase();
                return callName.match(/^(validate|sanitize|check|verify|parse|decode)/) !== null ||
                    callText.match(/validate\.|sanitize\.|check\.|verify\.|parse\.|decode\./) !== null;
            });
            if (k3if(!isGated)) {
                seenPci010.add(bareName);
                findings.push(makeFinding("FUNGI-PCI-010", "UnsafeCardDataBindingUngated", "6.3", "high", `Binding '${bareName}' contains card-data keyword and is not immediately gated by a validation/sanitisation function (PCI Req 6.3).`, flowName, fileName));
            }
        }
    }
    // -----------------------------------------------------------------------
    // File-level checks (after all flows are visited)
    // -----------------------------------------------------------------------
    // FUNGI-PCI-009 — Req 12.6: file with 2+ payment flows, none have contract.intent
    if (k3if(paymentFlowNodes.length >= 2 && !anyPaymentFlowHasIntent)) {
        findings.push(makeFinding("FUNGI-PCI-009", "MultiplePaymentFlowsNoIntent", "12.6", "medium", `File contains ${paymentFlowNodes.length} payment flows but NONE have a contract { intent { ... } } block — security policy documentation is required (PCI Req 12.6).`, undefined, fileName));
    }
    return buildReport(source, findings, auditedAt, fileName, analyzerBlind, requireFullAttestation);
}
// ---------------------------------------------------------------------------
// Report builder
// ---------------------------------------------------------------------------
function buildReport(source, findings, auditedAt, _fileName, analyzerBlind = false, requireFullAttestation = false) {
    const critical = findings.filter(f => f.severity === "critical");
    const high = findings.filter(f => f.severity === "high");
    const failedReqs = new Set(findings.map(f => f.pciRequirement));
    const failedRequirements = Array.from(failedReqs);
    const passedRequirements = ALL_PCI_REQUIREMENTS.filter(r => !failedReqs.has(r));
    // attestedRequirements: modelled AND not failed = positively attested clean.
    // (Identical to passedRequirements today; kept as a distinct, intention-revealing
    // field so "we evaluated and it passed" is never conflated with "we never looked".)
    const attestedRequirements = passedRequirements;
    // 0084-pci-unknown: the families this static checker cannot model are ALWAYS
    // surfaced as not-attested, never silently rolled into passedRequirements.
    const notAttested = [...PCI_UNMODELLED_FAMILIES];
    // K3 verdict (NIST SP 800-207 T6, deny-by-default):
    //   any modelled requirement failed            -> "fail"
    //   blind (parse failure)                       -> "indeterminate"
    //   requireFullAttestation but something un-attested -> "indeterminate"
    //   else (every modelled requirement clean)     -> "pass"
    const hasGateFinding = critical.length > 0 || high.length > 0;
    const incompleteAttestation = requireFullAttestation && notAttested.length > 0;
    const verdict = hasGateFinding ? "fail"
        : analyzerBlind ? "indeterminate"
            : incompleteAttestation ? "indeterminate"
                : "pass";
    // Boundary collapse: only a positive "pass" authorizes. (analyzerBlind already
    // pushes a high finding, so hasGateFinding is true on parse failure too — the
    // explicit analyzerBlind branch is belt-and-suspenders for the indeterminate label.)
    const passed = verdict === "pass";
    const sourceSnippet = source.slice(0, 200) + (source.length > 200 ? "..." : "");
    return {
        schemaVersion: "fungi.pci-audit.v1",
        pciDssVersion: "4.0.1",
        source: sourceSnippet,
        findings,
        critical,
        high,
        requirementsCovered: [...ALL_PCI_REQUIREMENTS],
        passedRequirements,
        failedRequirements,
        attestedRequirements,
        notAttested,
        verdict,
        auditedAt,
        passed,
    };
}
