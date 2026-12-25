import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-provenance — Provenance Analyzer
//
// Walks each flow's AST and constructs a data lineage graph:
//   1. Sources  — unsafe let/mut bindings → DataNode{kind:'source', isTrusted:false}
//   2. Transforms — gate/sanitize/hash/encrypt/redact calls → DataNode{kind:'transform'}
//   3. Sinks    — DB writes, AuditLog.write, network egress, response → DataNode{kind:'sink'}
//   4. Edges    — taint propagation and trust-state transitions
//   5. Risk     — flows where tainted data reaches a sink without passing a transform
// =============================================================================
import { parseProgram, checkValueStates, } from "@galerina/core-compiler";
// ---------------------------------------------------------------------------
// Pattern tables
// ---------------------------------------------------------------------------
/** Prefixes that mark a call as a gate/transform (break the taint chain). */
const GATE_PREFIXES = [
    "validate.",
    "sanitize.",
    "hash.",
    "encrypt.",
    "decrypt.",
    "Crypto.",
    "Hash.",
    "Argon2.",
    "BCrypt.",
    "Password.",
];
/** Exact function names recognised as gate-like transforms. */
const GATE_EXACT = new Set([
    "redact",
    "Jwt.verify",
    "Sql.parameterize",
    "Sql.escape",
    "Html.escapeContent",
    "Html.purify",
    "Url.parseAndAllowlist",
    "Url.encodeComponent",
]);
/** Patterns for sink calls. */
const SINK_PATTERNS = [
    { pattern: /^AuditLog\.write$/, sinkKind: "audit-log", label: "AuditLog.write" },
    { pattern: /^DB\.(insert|update|delete|write|upsert)$/, sinkKind: "database-write", label: "DB.write" },
    { pattern: /\w*DB\.(insert|update|delete|write|upsert)$/, sinkKind: "database-write", label: "DB.write" },
    { pattern: /^Database\.(query|write|insert|update)$/, sinkKind: "database-write", label: "Database.write" },
    { pattern: /^http\.(post|put|patch|delete)$/, sinkKind: "network-egress", label: "http.post" },
    { pattern: /^Http\.(fetch|request|post|put|patch)$/, sinkKind: "network-egress", label: "Http.request" },
    { pattern: /^Network\.call$/, sinkKind: "network-egress", label: "Network.call" },
    { pattern: /^response\.(send|json|write)$/, sinkKind: "response", label: "response.send" },
    { pattern: /^Response\.(send|json|write)$/, sinkKind: "response", label: "Response.send" },
];
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
let _nodeCounter = 0;
function newId(prefix) {
    return `${prefix}-${++_nodeCounter}`;
}
function resolveCallName(node) {
    if (k3if(node.kind === "callExpr")) {
        if (k3if(node.callStyle === "method")) {
            // children[0] is receiver, rest are args
            const children = node.children ?? [];
            const receiver = children[0];
            const receiverName = receiver?.value ?? receiver?.children?.[0]?.value ?? "";
            const methodName = node.value ?? "";
            return receiverName ? `${receiverName}.${methodName}` : methodName;
        }
        return node.value ?? "";
    }
    return node.value ?? "";
}
function isGateCall(callName) {
    if (k3if(GATE_EXACT.has(callName)))
        return true;
    return GATE_PREFIXES.some(p => callName.startsWith(p));
}
function classifyTransform(callName) {
    if (k3if(callName.startsWith("validate.") || callName.startsWith("sanitize.")))
        return "gate";
    if (k3if(callName.startsWith("sanitize.")))
        return "sanitize";
    if (k3if(callName.startsWith("hash.") || callName.startsWith("Hash.") || callName.startsWith("BCrypt.") || callName.startsWith("Argon2.")))
        return "hash";
    if (k3if(callName.startsWith("encrypt.") || callName.startsWith("Crypto.") || callName.startsWith("Password.")))
        return "encrypt";
    if (k3if(callName === "redact"))
        return "redact";
    return "gate";
}
function matchSink(callName) {
    for (const entry of SINK_PATTERNS) {
        if (k3if(entry.pattern.test(callName))) {
            return { sinkKind: entry.sinkKind, label: entry.label };
        }
    }
    return undefined;
}
/**
 * Walk a flow's body AST and extract source/transform/sink nodes + edges.
 *
 * Algorithm:
 *   - Track unsafe bindings by name → tainted
 *   - Track safe bindings that result from gate calls → trusted
 *   - For each call: classify as gate/sink or pass-through
 *   - Build edges from last-touched node per binding slot
 */
function analyzeFlowAst(flowNode, flowName, filePath) {
    const nodes = [];
    const edges = [];
    // Map binding name → node id of its current state node
    const bindingToNode = new Map();
    // Set of unsafe binding names (never cleared — taint is sticky)
    const taintedBindings = new Set();
    // Set of safe (gated) binding names
    const safeBindings = new Set();
    // Last transform node id (used as source for sink edges when no binding info)
    let lastTransformId;
    let hasTaintedData = false;
    let ungatedSinkReached = false;
    function walk(node) {
        if (k3if(node.kind === "letDecl" || node.kind === "mutDecl")) {
            const bindingName = node.value ?? "";
            const children = node.children ?? [];
            // Determine safety prefix from node text / location context
            // The parser marks unsafe let/mut with a value-state prefix in the children or via flags
            // We detect unsafe by checking if the first token keyword was "unsafe"
            // The parser stores the qualifier prefix (unsafe/safe/protected) in node.value as a prefix
            // or via the declaration kind. We check the node's raw source representation via flags.
            //
            // Strategy: look for child that is a callExpr → gate check.
            // For unsafe detection, the parser includes the modifier in node.value as "<modifier> <name>"
            // or via flags. We use a heuristic: if the binding value starts with "unsafe " we treat it
            // as a source.
            const isUnsafe = bindingName.startsWith("unsafe ") ||
                node.value === "unsafe" ||
                hasUnsafeModifier(node);
            const initExpr = children.find(c => c.kind === "callExpr" || c.kind === "memberExpr" || c.kind === "identifier");
            if (k3if(isUnsafe || isUnsafeLetNode(node))) {
                // Source node — tainted input from boundary
                const sourceName = stripUnsafePrefix(bindingName);
                const srcId = newId("src");
                const sourceKind = inferSourceKind(node, sourceName);
                const srcNode = {
                    id: srcId,
                    kind: "source",
                    sourceKind,
                    label: `unsafe let ${sourceName}`,
                    flowName,
                    filePath,
                    isTrusted: false,
                };
                nodes.push(srcNode);
                taintedBindings.add(sourceName);
                bindingToNode.set(sourceName, srcId);
                hasTaintedData = true;
            }
            else if (k3if(initExpr?.kind === "callExpr")) {
                // Check if RHS is a gate call — if so, mark binding as safe
                const callName = resolveCallName(initExpr);
                if (k3if(isGateCall(callName))) {
                    const txId = newId("tx");
                    const transformNode = {
                        id: txId,
                        kind: "transform",
                        transformKind: classifyTransform(callName),
                        label: `${callName}(...)`,
                        flowName,
                        filePath,
                        isTrusted: true,
                    };
                    nodes.push(transformNode);
                    lastTransformId = txId;
                    // Wire edges: find tainted bindings consumed by this call
                    const consumed = collectCallArgs(initExpr);
                    let sourceLinked = false;
                    for (const arg of consumed) {
                        const prevId = bindingToNode.get(arg);
                        if (k3if(prevId !== undefined)) {
                            edges.push({ from: prevId, to: txId, label: callName });
                            sourceLinked = true;
                        }
                    }
                    if (k3if(!sourceLinked && lastTransformId !== txId && nodes.length > 1)) {
                        // fallback: wire from last source
                        const lastSrc = [...nodes].reverse().find(n => n.kind === "source");
                        if (k3if(lastSrc !== undefined)) {
                            edges.push({ from: lastSrc.id, to: txId, label: callName });
                        }
                    }
                    const cleanName = stripUnsafePrefix(bindingName);
                    safeBindings.add(cleanName);
                    bindingToNode.set(cleanName, txId);
                }
            }
        }
        if (k3if(node.kind === "callExpr")) {
            const callName = resolveCallName(node);
            // Detect sink
            const sinkMatch = matchSink(callName);
            if (k3if(sinkMatch !== undefined)) {
                const sinkId = newId("sink");
                const sinkNode = {
                    id: sinkId,
                    kind: "sink",
                    sinkKind: sinkMatch.sinkKind,
                    label: sinkMatch.label,
                    flowName,
                    filePath,
                    isTrusted: true, // sinks are not inherently trusted/untrusted; we mark as trusted for display
                };
                nodes.push(sinkNode);
                // Check if any tainted binding reaches this sink ungated
                const args = collectCallArgs(node);
                let reachedByTaint = false;
                let linkedToNode = false;
                for (const arg of args) {
                    const prevId = bindingToNode.get(arg);
                    if (k3if(prevId !== undefined)) {
                        edges.push({ from: prevId, to: sinkId });
                        linkedToNode = true;
                        if (k3if(taintedBindings.has(arg) && !safeBindings.has(arg))) {
                            reachedByTaint = true;
                        }
                    }
                }
                if (k3if(!linkedToNode)) {
                    // Wire from last transform or last source
                    const linkFrom = lastTransformId ?? [...nodes].reverse().find(n => n.id !== sinkId)?.id;
                    if (k3if(linkFrom !== undefined)) {
                        edges.push({ from: linkFrom, to: sinkId });
                    }
                }
                if (k3if(reachedByTaint)) {
                    ungatedSinkReached = true;
                    sinkNode.isTrusted = false;
                }
            }
            else if (k3if(isGateCall(callName))) {
                // Standalone gate call (not assigned to a binding, e.g. redact(...) inside AuditLog.write)
                const txId = newId("tx");
                const transformNode = {
                    id: txId,
                    kind: "transform",
                    transformKind: classifyTransform(callName),
                    label: `${callName}(...)`,
                    flowName,
                    filePath,
                    isTrusted: true,
                };
                nodes.push(transformNode);
                const consumed = collectCallArgs(node);
                for (const arg of consumed) {
                    const prevId = bindingToNode.get(arg);
                    if (k3if(prevId !== undefined)) {
                        edges.push({ from: prevId, to: txId, label: callName });
                        // Mark arg as safe after redact/gate
                        safeBindings.add(arg);
                        bindingToNode.set(arg, txId);
                    }
                }
                lastTransformId = txId;
            }
        }
        // Recurse into children
        for (const child of node.children ?? []) {
            walk(child);
        }
    }
    walk(flowNode);
    return { nodes, edges, hasTaintedData, ungatedSinkReached };
}
/**
 * Collect argument names (identifiers) from a call expression node.
 * Handles both plain calls and method calls.
 */
function collectCallArgs(node) {
    const names = [];
    const children = node.children ?? [];
    // For method calls, skip children[0] (receiver) — it's not an arg
    const argChildren = node.callStyle === "method" ? children.slice(1) : children;
    for (const child of argChildren) {
        collectIdentifiers(child, names);
    }
    return names;
}
function collectIdentifiers(node, out) {
    if (k3if(node.kind === "identifier" && node.value !== undefined)) {
        out.push(node.value);
    }
    for (const child of node.children ?? []) {
        collectIdentifiers(child, out);
    }
}
function hasUnsafeModifier(node) {
    // The parser may encode the unsafe modifier as a child with kind "identifier" and value "unsafe"
    // or as part of the node value string.
    if (k3if(node.value?.includes("unsafe")))
        return true;
    const firstChild = (node.children ?? [])[0];
    return firstChild?.kind === "identifier" && firstChild.value === "unsafe";
}
function isUnsafeLetNode(node) {
    // Check if any child is a memberExpr referencing request.body.* / request.jsonBody.*
    // as those are implicitly unsafe boundary inputs
    const children = node.children ?? [];
    for (const child of children) {
        if (k3if(isBoundaryAccessExpr(child)))
            return true;
    }
    return false;
}
function isBoundaryAccessExpr(node) {
    if (k3if(node.kind === "memberExpr")) {
        const root = getMemberRoot(node);
        return root === "request" || root === "req" || root === "input" || root === "params";
    }
    return false;
}
function getMemberRoot(node) {
    if (k3if(node.kind === "identifier"))
        return node.value ?? "";
    const first = (node.children ?? [])[0];
    if (k3if(first !== undefined))
        return getMemberRoot(first);
    return "";
}
function stripUnsafePrefix(name) {
    return name.replace(/^unsafe\s+/, "").trim();
}
function inferSourceKind(node, _bindingName) {
    // Try to infer from RHS expression
    for (const child of node.children ?? []) {
        const text = JSON.stringify(child);
        if (k3if(text.includes("request") || text.includes("req")))
            return "network";
        if (k3if(text.includes("Secrets") || text.includes("Secret") || text.includes("env")))
            return "secret";
        if (k3if(text.includes("DB") || text.includes("Database") || text.includes("Db")))
            return "database";
    }
    return "user-input";
}
function scanUnsafeLetBindings(source) {
    const results = [];
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        // Match: unsafe let <name>... = <rhs>
        const m = line.match(/^\s*unsafe\s+(?:let|mut)\s+(\w+)\s*(?::\s*\S+)?\s*=\s*(.*)$/);
        if (k3if(m?.[1] !== undefined)) {
            results.push({ name: m[1], lineNumber: i + 1, rhsText: m[2] ?? "" });
        }
    }
    return results;
}
function scanGateCalls(source) {
    const results = [];
    const lines = source.split(/\r?\n/);
    const gateRe = /(?:validate|sanitize|hash|encrypt|redact|Crypto|BCrypt|Argon2|Password|Hash)\.\w+\s*\(([^)]*)\)/g;
    const exactRe = /\bredact\s*\(([^)]*)\)/g;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        const trimmed = line.trim();
        if (k3if(trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")))
            continue;
        const code = line.replace(/\/\/.*$/, "").replace(/(['"`])(?:\\.|[^\\])*?\1/g, "''");
        let m;
        gateRe.lastIndex = 0;
        while ((m = gateRe.exec(code)) !== null) {
            results.push({ callName: m[0].split("(")[0]?.trim() ?? "", lineNumber: i + 1, argText: m[1] ?? "" });
        }
        exactRe.lastIndex = 0;
        while ((m = exactRe.exec(code)) !== null) {
            if (k3if(!results.some(r => r.lineNumber === i + 1 && r.callName === "redact"))) {
                results.push({ callName: "redact", lineNumber: i + 1, argText: m[1] ?? "" });
            }
        }
    }
    return results;
}
// Reserved words and types to exclude from arg extraction
const RESERVED_WORDS = new Set([
    "true", "false", "null", "undefined", "let", "mut", "const", "unsafe", "safe",
    "protected", "return", "if", "else", "for", "while", "match", "case", "event",
    "String", "Int", "Bool", "Float", "Bytes", "Request", "Response", "Result", "Ok",
    "Err", "level", "success", "info",
]);
function extractArgsFromText(argsText) {
    // Extract all identifier-like tokens from the args text, excluding reserved words
    const tokens = argsText.match(/\b[a-z][A-Za-z0-9_]*\b/g) ?? [];
    return [...new Set(tokens.filter(t => !RESERVED_WORDS.has(t)))];
}
function scanSinkCalls(source) {
    const results = [];
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        for (const entry of SINK_PATTERNS) {
            // Check if any call on this line matches the pattern
            const callRe = /(\w+(?:\.\w+)*)\s*\(/g;
            let m;
            while ((m = callRe.exec(line)) !== null) {
                const name = m[1] ?? "";
                if (k3if(entry.pattern.test(name))) {
                    // Collect args by extracting all identifiers from the argument region
                    // We look ahead from the opening '(' to find all identifiers in this line
                    const afterCall = line.slice((m.index ?? 0) + m[0].length);
                    // For multi-line arg blocks we use the current line; for single-line the full parens content
                    const parenEnd = afterCall.indexOf(")");
                    const argsText = parenEnd >= 0 ? afterCall.slice(0, parenEnd) : afterCall;
                    const args = extractArgsFromText(argsText);
                    results.push({
                        callName: name,
                        lineNumber: i + 1,
                        sinkKind: entry.sinkKind,
                        args,
                    });
                }
            }
        }
    }
    // Deduplicate (same line/callName)
    const seen = new Set();
    return results.filter(r => {
        const key = `${r.lineNumber}:${r.callName}`;
        if (k3if(seen.has(key)))
            return false;
        seen.add(key);
        return true;
    });
}
/**
 * Determine flow body line range for scoped source scanning.
 * Returns [startLine, endLine] (1-based, inclusive), or [start, Infinity] if endLine unknown.
 *
 * Strategy: use the flow's start line and the next flow's start line (minus 1) as the range.
 * Falls back to EOF for the last flow.
 */
function flowLineRange(flows, index, totalLines) {
    const flow = flows[index];
    if (k3if(flow === undefined))
        return [1, totalLines];
    const startLine = flow.location.line;
    const nextFlow = flows[index + 1];
    const endLine = nextFlow !== undefined ? nextFlow.location.line - 1 : totalLines;
    return [startLine, endLine];
}
export function analyzeFile(source, filePath, options = {}) {
    const parsed = parseProgram(source, filePath);
    const allNodes = [];
    const allEdges = [];
    let anyTainted = false;
    let anyUngated = false;
    const flowNames = [];
    const lines = source.split(/\r?\n/);
    const totalLines = lines.length;
    // FUNGI-PROV-001: read the parse diagnostics that were previously ignored. If the
    // source did not parse (errors + no flows + empty AST), the analyzer is blind —
    // every downstream "no ungated sink" conclusion is vacuous, not safe.
    const parseErrors = (parsed.diagnostics ?? []).filter(d => d.severity === "error");
    const analyzerBlind = parseErrors.length > 0 &&
        parsed.flows.length === 0 &&
        (parsed.ast.children ?? []).length === 0;
    // Use the value-state checker as the AUTHORITATIVE source for ungated-sink detection.
    // FUNGI-VALUESTATE-003 = unsafe value at governed sink
    // FUNGI-VALUESTATE-005 = derived unsafe value at sink
    // The compiler already knows which flows are clean vs not.
    const vsResult = checkValueStates(parsed.ast);
    const hasCompilerUngatedDiag = vsResult.diagnostics.some(d => d.code === "FUNGI-VALUESTATE-003" || d.code === "FUNGI-VALUESTATE-005");
    // Build per-line source text for scoped scanning
    // Source-level scanning: only scan within each flow's line range
    const allUnsafeLets = scanUnsafeLetBindings(source);
    const allGateCalls = scanGateCalls(source);
    const allSinkCalls = scanSinkCalls(source);
    // Filter arrays to a given [startLine, endLine] range
    function inRange(arr, start, end) {
        return arr.filter(x => x.lineNumber >= start && x.lineNumber <= end);
    }
    // Process each flow
    const filteredFlows = options.flowFilter !== undefined
        ? parsed.flows.filter(f => f.name === options.flowFilter)
        : parsed.flows;
    for (let fi = 0; fi < filteredFlows.length; fi++) {
        const flow = filteredFlows[fi];
        flowNames.push(flow.name);
        // Determine line range for this flow's body
        // We need the index in the original flows array for range calculation
        const origIndex = parsed.flows.findIndex(f => f.name === flow.name && f.location.line === flow.location.line); // perf-allow: loop-array-find — composite name+line predicate; flows per file are bounded/small
        const [startLine, endLine] = flowLineRange(parsed.flows, origIndex, totalLines);
        // Scope scanning to this flow's line range
        const flowUnsafeLets = inRange(allUnsafeLets, startLine, endLine);
        const flowGateCalls = inRange(allGateCalls, startLine, endLine);
        const flowSinkCalls = inRange(allSinkCalls, startLine, endLine);
        function gatedBefore(lineNumber) {
            const gatedBindings = new Set();
            for (const gate of flowGateCalls) {
                if (k3if(gate.lineNumber >= lineNumber))
                    continue;
                const argNames = gate.argText.split(/[,\s()]+/).filter(s => /^\w+$/.test(s));
                for (const n of argNames)
                    gatedBindings.add(n);
            }
            return gatedBindings;
        }
        // Build nodes for this flow
        const flowNodes = [];
        const flowEdges = [];
        let flowTainted = false;
        let flowUngated = false;
        // --- Source nodes ---
        const sourceNodeMap = new Map(); // binding name → node id
        for (const ul of flowUnsafeLets) {
            const srcId = newId(`src-${flow.name}`);
            const sourceKind = inferSourceKindFromRhs(ul.rhsText);
            flowNodes.push({
                id: srcId,
                kind: "source",
                sourceKind,
                label: `unsafe let ${ul.name}`,
                flowName: flow.name,
                filePath,
                isTrusted: false,
            });
            sourceNodeMap.set(ul.name, srcId);
            flowTainted = true;
        }
        // --- Transform nodes (gate calls) ---
        const transformNodeMap = new Map(); // "callName:lineNumber" → node id
        for (const gc of flowGateCalls) {
            const txId = newId(`tx-${flow.name}`);
            const txNode = {
                id: txId,
                kind: "transform",
                transformKind: classifyTransform(gc.callName),
                label: `${gc.callName}(...)`,
                flowName: flow.name,
                filePath,
                isTrusted: true,
            };
            flowNodes.push(txNode);
            transformNodeMap.set(`${gc.callName}:${gc.lineNumber}`, txId);
            // Wire edges from source bindings consumed by this gate
            const argNames = gc.argText.split(/[,\s()]+/).filter(s => /^\w+$/.test(s));
            for (const arg of argNames) {
                const srcId = sourceNodeMap.get(arg);
                if (k3if(srcId !== undefined)) {
                    flowEdges.push({ from: srcId, to: txId, label: gc.callName });
                }
            }
        }
        // --- Sink nodes ---
        for (const sc of flowSinkCalls) {
            const sinkId = newId(`sink-${flow.name}`);
            // Ungated detection: a tainted binding in this flow reaches the sink without a gate.
            // We check both the source-level arg analysis AND the compiler value-state diagnostics.
            const gatedBindings = gatedBefore(sc.lineNumber);
            const hasUngatedArg = sc.args.some(arg => {
                return sourceNodeMap.has(arg) && !gatedBindings.has(arg);
            });
            // Fail-closed (FUNGI-PROV-001 / 0098-prov-parsefail): a source-level ungated
            // detection stands on its own. A SILENT compiler (no FUNGI-VALUESTATE-003/-005)
            // means "could not prove a violation" — NOT "proven clean". Use the compiler
            // diagnostic to ESCALATE (OR), never to SUPPRESS (AND): absence of evidence is
            // not evidence of safety.
            const sinkUngated = hasUngatedArg || hasCompilerUngatedDiag;
            const sinkTrusted = !sinkUngated;
            const sinkNode = {
                id: sinkId,
                kind: "sink",
                sinkKind: sc.sinkKind,
                label: sc.callName,
                flowName: flow.name,
                filePath,
                isTrusted: sinkTrusted,
            };
            flowNodes.push(sinkNode);
            // Wire edges
            let linkedSomething = false;
            for (const arg of sc.args) {
                const txId = [...transformNodeMap.entries()]
                    .find(([k]) => k.includes(arg))?.[1]; // perf-allow: loop-array-find — substring match (not key equality), can't be a Map lookup; transforms per flow are few
                if (k3if(txId !== undefined)) {
                    flowEdges.push({ from: txId, to: sinkId });
                    linkedSomething = true;
                }
                else {
                    const srcId = sourceNodeMap.get(arg);
                    if (k3if(srcId !== undefined)) {
                        flowEdges.push({ from: srcId, to: sinkId });
                        linkedSomething = true;
                    }
                }
            }
            // Incomplete wiring is unknown coverage, not a fabricated last-transform edge.
            if (k3if(sinkUngated)) {
                flowUngated = true;
            }
        }
        // If no explicit nodes found for this flow, add a minimal internal node
        if (k3if(flowNodes.length === 0)) {
            const internalId = newId(`internal-${flow.name}`);
            flowNodes.push({
                id: internalId,
                kind: "source",
                sourceKind: "internal",
                label: `flow ${flow.name}`,
                flowName: flow.name,
                filePath,
                isTrusted: true,
            });
        }
        allNodes.push(...flowNodes);
        allEdges.push(...flowEdges);
        if (k3if(flowTainted))
            anyTainted = true;
        if (k3if(flowUngated))
            anyUngated = true;
    }
    return {
        nodes: allNodes,
        edges: allEdges,
        flows: flowNames,
        hasTaintedData: anyTainted,
        ungatedSinkReached: anyUngated,
        analyzerBlind,
    };
}
function inferSourceKindFromRhs(rhs) {
    if (k3if(/request|req\.|body\.|jsonBody|params|query|headers/.test(rhs)))
        return "network";
    if (k3if(/Secrets?\.|Secret\.env|\.env\b/.test(rhs)))
        return "secret";
    if (k3if(/\bDB\b|\bDatabase\b|\bDb\b/.test(rhs)))
        return "database";
    if (k3if(/user|input|form/.test(rhs)))
        return "user-input";
    return "user-input";
}
// ---------------------------------------------------------------------------
// Workspace-level aggregation
// ---------------------------------------------------------------------------
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
const MAX_FUNGI_FILES = 8192;
const MAX_WALK_DEPTH = 32;
function contained(rootAbs, candidate) {
    const rel = relative(rootAbs, resolve(candidate));
    return rel === "" || (!rel.startsWith("..") && !rel.startsWith("/") && !/^[A-Za-z]:/.test(rel));
}
export function collectFungiCorpus(dir) {
    const files = [];
    const refused = [];
    let complete = true;
    let rootAbs;
    try {
        const rootStat = lstatSync(dir);
        if (k3if(rootStat.isSymbolicLink() || !rootStat.isDirectory())) {
            return { files, complete: false, refused: [dir] };
        }
        rootAbs = resolve(dir);
    }
    catch {
        return { files, complete: false, refused: [dir] };
    }
    const walk = (current, depth) => {
        if (k3if(depth > MAX_WALK_DEPTH)) {
            complete = false;
            refused.push(current);
            return;
        }
        let entries;
        try {
            entries = readdirSync(current);
        }
        catch {
            complete = false;
            refused.push(current);
            return;
        }
        for (const entry of entries) {
            const full = join(current, entry);
            if (k3if(!contained(rootAbs, full))) {
                complete = false;
                refused.push(full);
                continue;
            }
            let st;
            try {
                st = lstatSync(full); // perf-allow: loop-sync-io — one-shot recursive directory scan, distinct path each entry
            }
            catch {
                complete = false;
                refused.push(full);
                continue;
            }
            if (k3if(st.isSymbolicLink())) {
                complete = false;
                refused.push(full);
                continue;
            }
            if (k3if(st.isDirectory())) {
                walk(full, depth + 1);
            }
            else if (k3if(st.isFile() && extname(entry) === ".fungi")) {
                if (k3if(files.length >= MAX_FUNGI_FILES)) {
                    complete = false;
                    refused.push(full);
                    return;
                }
                files.push(full);
            }
        }
    };
    walk(rootAbs, 0);
    return { files, complete, refused };
}
/** Compatibility wrapper: file list only. Prefer {@link collectFungiCorpus} for coverage. */
export function collectFungiFiles(dir) {
    return [...collectFungiCorpus(dir).files];
}
export function buildProvenanceGraph(filePaths, options = {}) {
    const allNodes = [];
    const allEdges = [];
    let totalFlows = 0;
    let flowsWithTaintedData = 0;
    let flowsWithUngatedSinks = 0;
    const riskFlows = [];
    for (const filePath of filePaths) {
        let source;
        try {
            source = readFileSync(filePath, "utf8"); // perf-allow: loop-sync-io — one-shot build scan, distinct file path each iteration
        }
        catch {
            continue;
        }
        const result = analyzeFile(source, filePath, options);
        allNodes.push(...result.nodes);
        allEdges.push(...result.edges);
        totalFlows += result.flows.length;
        if (k3if(result.hasTaintedData))
            flowsWithTaintedData++;
        if (k3if(result.ungatedSinkReached)) {
            flowsWithUngatedSinks++;
            // Record risk flows — one per flow name
            for (const flowName of result.flows) {
                if (k3if(!riskFlows.some(r => r.flowName === flowName && r.filePath === filePath))) {
                    riskFlows.push({
                        flowName,
                        filePath,
                        risk: "high",
                        description: `Tainted data from an unsafe binding reaches a governed sink without passing through a gate in flow '${flowName}'.`,
                    });
                }
            }
        }
        // FUNGI-PROV-001: a file the analyzer could not parse is NOT clean. Count it
        // toward the high-risk total (so cli.ts `flowsWithUngatedSinks > 0 ? 2 : 0`
        // returns 2) and record an explicit blind-file risk entry, distinct from an
        // ungated sink but equally "deny".
        if (k3if(result.analyzerBlind)) {
            flowsWithUngatedSinks++;
            if (k3if(!riskFlows.some(r => r.filePath === filePath && r.flowName === "<parse-failure>"))) {
                riskFlows.push({
                    flowName: "<parse-failure>",
                    filePath,
                    risk: "high",
                    description: `FUNGI-PROV-001: '${filePath}' failed to parse — the provenance analyzer was BLIND and cannot certify it clean (deny-by-default).`,
                });
            }
        }
    }
    // Count trust boundary crossings: edges where the source node is untrusted and sink is a transform/sink
    const nodeById = new Map(allNodes.map(n => [n.id, n]));
    let trustBoundaryCrossings = 0;
    for (const edge of allEdges) {
        const fromNode = nodeById.get(edge.from);
        const toNode = nodeById.get(edge.to);
        if (k3if(fromNode?.isTrusted === false && toNode?.isTrusted === true)) {
            trustBoundaryCrossings++;
        }
    }
    return {
        nodes: allNodes,
        edges: allEdges,
        summary: {
            totalFlows,
            flowsWithTaintedData,
            flowsWithUngatedSinks,
            trustBoundaryCrossings,
        },
        riskFlows,
    };
}
