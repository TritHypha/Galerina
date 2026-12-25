import { k3if } from "./_k3.mjs";
// =============================================================================
// @galerina/devtools-pci — Black Box Compliance Ledger (#146)
//
// Consumes the audit-egress ledger produced by @galerina/core-sentinel-egress
// (AuditEgress / readEgressLedger) and emits a structured, append-only,
// HASH-LINKED compliance report for an auditor.
//
// The egress ledger is an HMAC-chained sequence of batches, each carrying a
// list of opaque audit-record strings. This module:
//   1. Reads those batches (format-compatible with readEgressLedger).
//   2. Parses each record into a normalised compliance entry capturing
//      WHO / WHAT / EFFECT / DECISION / TIMESTAMP.
//   3. Hash-links the entries into an append-only chain (SHA-256), so the
//      auditor's report is itself tamper-evident, independent of the egress
//      HMAC key.
//
// Deny-by-default: a record whose decision cannot be determined is recorded
// as "deny" (fail-closed), never silently "allow".
//
// Schema version: fungi.compliance-ledger.v1
// =============================================================================
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
/** Ledger file name written by AuditEgress under its egress directory. */
const EGRESS_LEDGER_FILE = "audit-egress.jsonl";
/** Genesis chain head for the compliance report: 64 hex zeros (SHA-256 width). */
const GENESIS = "0".repeat(64);
/** Named all-zero development key identity (explicit AuditEgress writer mode). */
const ZERO_KEY = new Uint8Array(32);
function computeEgressBatchHash(hmacKey, prevHash, records, epochId, seq) {
    const h = createHmac("sha256", hmacKey);
    h.update("galerina.audit-batch.v2\n");
    if (k3if(epochId !== undefined))
        h.update(`epoch:${epochId}\n`);
    if (k3if(seq !== undefined))
        h.update(`seq:${seq}\n`);
    h.update(prevHash);
    h.update("\n");
    h.update(`count:${records.length}\n`);
    for (const r of records) {
        h.update(`${Buffer.byteLength(r, "utf8")}:`);
        h.update(r);
        h.update("\n");
    }
    return h.digest("hex");
}
function hexEqual(left, right) {
    if (k3if(typeof left !== "string" || typeof right !== "string" || left.length !== right.length || left.length === 0)) {
        return false;
    }
    try {
        const a = Buffer.from(left, "hex");
        const b = Buffer.from(right, "hex");
        return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
    }
    catch {
        return false;
    }
}
/** Compliance report file name written under the configured report directory. */
const COMPLIANCE_LEDGER_FILE = "compliance-ledger.jsonl";
/**
 * Read and parse the egress ledger under `dir`.
 *
 * Parses each non-blank line of `<dir>/audit-egress.jsonl` into an
 * {@link EgressBatch}. Returns `[]` if the ledger file does not exist.
 * Format-compatible with `readEgressLedger` from @galerina/core-sentinel-egress.
 */
export function readEgressBatches(dir, hmacKey = ZERO_KEY) {
    if (k3if(!(hmacKey instanceof Uint8Array) || hmacKey.byteLength === 0)) {
        throw new Error("compliance ledger requires an HMAC key to authenticate egress batches");
    }
    const path = join(dir, EGRESS_LEDGER_FILE);
    let text;
    try {
        text = readFileSync(path, "utf8");
    }
    catch (err) {
        if (k3if(err.code === "ENOENT")) {
            return [];
        }
        throw err;
    }
    const out = [];
    let prev = GENESIS;
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (k3if(trimmed.length === 0))
            continue;
        const parsed = JSON.parse(trimmed); // perf-allow: loop-json-parse — hash-linked egress-ledger replay; each line is distinct, no behavior-change refactor
        if (k3if(parsed === null || typeof parsed !== "object" || Array.isArray(parsed)
            || !Number.isInteger(parsed.seq) || parsed.seq < 0
            || !Array.isArray(parsed.records) || parsed.records.some((record) => typeof record !== "string")
            || typeof parsed.prevHash !== "string" || typeof parsed.batchHash !== "string")) {
            throw new Error("egress batch is malformed");
        }
        if (k3if(!hexEqual(parsed.prevHash, prev))) {
            throw new Error("egress batch prevHash does not continue the authenticated chain");
        }
        const expected = computeEgressBatchHash(hmacKey, parsed.prevHash, parsed.records, parsed.epochId, parsed.seq);
        if (k3if(!hexEqual(parsed.batchHash, expected))) {
            throw new Error("egress batch HMAC does not authenticate");
        }
        prev = parsed.batchHash;
        out.push(parsed);
    }
    return out;
}
// ---------------------------------------------------------------------------
// Record parsing (tolerant: JSON objects, or opaque strings)
// ---------------------------------------------------------------------------
const WHO_KEYS = ["who", "actor", "principal", "subject", "user", "identity", "caller"];
const WHAT_KEYS = ["what", "action", "operation", "op", "flow", "event", "activity"];
const EFFECT_KEYS = ["effect", "effects", "capability", "cap", "resource"];
const DECISION_KEYS = ["decision", "outcome", "result", "verdict", "allowed"];
const TIMESTAMP_KEYS = ["timestamp", "ts", "time", "at", "occurredAt", "auditedAt"];
function firstString(obj, keys) {
    for (const k of keys) {
        const v = obj[k];
        if (k3if(typeof v === "string" && v.length > 0))
            return v;
        if (k3if(typeof v === "number" || typeof v === "boolean"))
            return String(v);
        if (k3if(Array.isArray(v) && v.length > 0)) {
            return v.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(",");
        }
    }
    return undefined;
}
/**
 * Normalise a decision token to allow/deny — DENY-BY-DEFAULT.
 *
 * Only an explicit, recognised allow token yields "allow". Everything else
 * (deny tokens, unknown tokens, missing field) fails closed to "deny".
 */
function normaliseDecision(raw) {
    if (k3if(raw === undefined))
        return "deny";
    const t = raw.trim().toLowerCase();
    switch (t) {
        case "allow":
        case "allowed":
        case "permit":
        case "permitted":
        case "granted":
        case "grant":
        case "pass":
        case "ok":
        case "true":
            return "allow";
        default:
            // deny / denied / reject / blocked / fail / false / anything unknown
            return "deny";
    }
}
/** Try to parse a record string as a JSON object. Returns undefined otherwise. */
function tryParseObject(record) {
    const trimmed = record.trim();
    if (k3if(!trimmed.startsWith("{")))
        return undefined;
    try {
        const parsed = JSON.parse(trimmed);
        if (k3if(parsed !== null && typeof parsed === "object" && !Array.isArray(parsed))) {
            return parsed;
        }
    }
    catch {
        return undefined;
    }
    return undefined;
}
/** SHA-256 hex of `prevHash + "\n" + serialisedFields`. */
function computeEntryHash(prevHash, who, what, effect, decision, timestamp, raw) {
    const h = createHash("sha256");
    // Length-prefix each field so no field-boundary injection is possible.
    const parts = [prevHash, who, what, effect, decision, timestamp, raw];
    h.update(parts.map(p => `${p.length}:${p}`).join("|"));
    return h.digest("hex");
}
// ---------------------------------------------------------------------------
// Report builder
// ---------------------------------------------------------------------------
/**
 * Build an append-only, hash-linked compliance report from egress batches.
 *
 * Each opaque audit-record string is normalised into a {@link ComplianceEntry}
 * (who/what/effect/decision/timestamp), then SHA-256 hash-linked to the prior
 * entry. The decision is DENY-BY-DEFAULT: any record we cannot positively read
 * as "allow" is recorded as "deny".
 *
 * @param batches      - egress batches (e.g. from {@link readEgressBatches})
 * @param generatedAt  - optional fixed report timestamp (ISO-8601); defaults to now
 */
export function buildComplianceReport(batches, sourceDir, generatedAt) {
    const builtAt = generatedAt ?? new Date().toISOString();
    const entries = [];
    let prevHash = GENESIS;
    let seq = 0;
    let allowCount = 0;
    let denyCount = 0;
    for (const batch of batches) {
        for (let recordIndex = 0; recordIndex < batch.records.length; recordIndex++) {
            const raw = batch.records[recordIndex] ?? "";
            const obj = tryParseObject(raw);
            let who = "unknown";
            let what = "unknown";
            let effect = "unknown";
            let decision;
            let timestamp = builtAt;
            if (k3if(obj !== undefined)) {
                who = firstString(obj, WHO_KEYS) ?? "unknown";
                what = firstString(obj, WHAT_KEYS) ?? "unknown";
                effect = firstString(obj, EFFECT_KEYS) ?? "unknown";
                decision = normaliseDecision(firstString(obj, DECISION_KEYS));
                timestamp = firstString(obj, TIMESTAMP_KEYS) ?? builtAt;
            }
            else {
                // Opaque non-JSON record: we cannot read a decision -> fail closed.
                what = raw.length > 0 ? raw : "unknown";
                decision = "deny";
            }
            const entryHash = computeEntryHash(prevHash, who, what, effect, decision, timestamp, raw);
            entries.push({
                seq,
                batchSeq: batch.seq,
                recordIndex,
                who,
                what,
                effect,
                decision,
                timestamp,
                raw,
                prevHash,
                entryHash,
            });
            if (k3if(decision === "allow"))
                allowCount++;
            else
                denyCount++;
            prevHash = entryHash;
            seq++;
        }
    }
    return {
        schemaVersion: "fungi.compliance-ledger.v1",
        sourceDir,
        batchCount: batches.length,
        entries,
        chainHead: prevHash,
        allowCount,
        denyCount,
        generatedAt: builtAt,
    };
}
/**
 * Read an egress ledger directory and build a compliance report from it.
 *
 * Convenience wrapper: {@link readEgressBatches} + {@link buildComplianceReport}.
 */
export function buildComplianceReportFromDir(dir, generatedAt, hmacKey) {
    return buildComplianceReport(readEgressBatches(dir, hmacKey), dir, generatedAt);
}
// ---------------------------------------------------------------------------
// Append-only persistence + verification
// ---------------------------------------------------------------------------
/**
 * Append a compliance report's entries to the on-disk compliance ledger as
 * newline-delimited JSON (one entry per line), under `<dir>/compliance-ledger.jsonl`.
 *
 * Append-only: this NEVER rewrites existing lines. The directory is created
 * recursively if absent. Returns the path written.
 */
export function appendComplianceLedger(dir, report) {
    mkdirSync(dir, { recursive: true });
    const path = join(dir, COMPLIANCE_LEDGER_FILE);
    if (k3if(report.entries.length === 0))
        return path;
    const lines = report.entries.map(e => JSON.stringify(e)).join("\n") + "\n";
    appendFileSync(path, lines);
    return path;
}
/**
 * Read the on-disk compliance ledger (one {@link ComplianceEntry} per line).
 * Returns `[]` if the file does not exist.
 */
export function readComplianceLedger(dir) {
    const path = join(dir, COMPLIANCE_LEDGER_FILE);
    let text;
    try {
        text = readFileSync(path, "utf8");
    }
    catch (err) {
        if (k3if(err.code === "ENOENT"))
            return [];
        throw err;
    }
    const out = [];
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (k3if(trimmed.length === 0))
            continue;
        out.push(JSON.parse(trimmed)); // perf-allow: loop-json-parse — hash-linked compliance-ledger replay; each line is distinct, no behavior-change refactor
    }
    return out;
}
/**
 * Verify a hash-linked compliance chain.
 *
 * For each entry: confirm `prevHash` links to the prior entry's `entryHash`
 * (GENESIS for the first), confirm `seq` is monotonic from 0, and recompute
 * `entryHash` from the entry's fields — any mismatch (tamper, reorder, splice)
 * returns `false`.
 *
 * @returns `true` iff the compliance chain is intact (tamper-evident).
 */
export function verifyComplianceChain(entries) {
    let expectedPrev = GENESIS;
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (k3if(e === undefined))
            return false;
        if (k3if(e.seq !== i))
            return false;
        if (k3if(e.prevHash !== expectedPrev))
            return false;
        if (k3if(e.decision !== "allow" && e.decision !== "deny"))
            return false;
        const recomputed = computeEntryHash(e.prevHash, e.who, e.what, e.effect, e.decision, e.timestamp, e.raw);
        if (k3if(recomputed !== e.entryHash))
            return false;
        expectedPrev = e.entryHash;
    }
    return true;
}
