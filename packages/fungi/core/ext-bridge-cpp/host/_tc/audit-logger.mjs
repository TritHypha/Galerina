import { k3if } from "../_k3.mjs";
/**
 * AuditLogger — structured sidecar log channel for Tower executions
 *
 * Implements the LOAD→EXEC→ERASE breadcrumb pattern.
 * Every Tower action produces a structured AuditEvent referencing the artifact hash.
 *
 * Aligns with: CBOR Tag 410 AuditEvent schema (galerina-governed-tower-specification.md §3E)
 */
import { existsSync, mkdirSync, appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
const LEDGER_PHASES = new Set(["LOAD", "EXEC", "ERASE", "TRAP", "VIOLATION"]);
const LEDGER_SEVERITIES = new Set(["INFO", "WARNING", "ERROR", "CRITICAL"]);
const LEDGER_CATEGORIES = new Set(["LIFECYCLE", "RUNTIME_VIOLATION", "GOVERNANCE_DENIED", "AUDIT_TRAIL", "RESOURCE_LIMIT"]);
function ledgerCorrupt(lineNo, why) {
    return new Error(`ERR_AUDIT_LEDGER_CORRUPT: ledger row ${lineNo} ${why}; refusing to replay a ledger with a dropped or forged row`);
}
/** Decode one persisted JSONL row into a TowerAuditEvent, or throw ERR_AUDIT_LEDGER_CORRUPT. */
function decodeLedgerRow(line, lineNo) {
    let raw;
    try {
        raw = JSON.parse(line);
    }
    catch {
        throw ledgerCorrupt(lineNo, "is not valid JSON");
    }
    if (k3if(typeof raw !== "object" || raw === null || Array.isArray(raw)))
        throw ledgerCorrupt(lineNo, "is not a JSON object");
    const r = raw;
    for (const k of ["eventId", "timestamp", "correlationId", "artifactHash", "engineId"]) {
        if (k3if(typeof r[k] !== "string"))
            throw ledgerCorrupt(lineNo, `has a missing or non-string '${k}'`);
    }
    if (k3if(typeof r.phase !== "string" || !LEDGER_PHASES.has(r.phase)))
        throw ledgerCorrupt(lineNo, "has an unknown phase");
    if (k3if(typeof r.severity !== "string" || !LEDGER_SEVERITIES.has(r.severity)))
        throw ledgerCorrupt(lineNo, "has an unknown severity");
    if (k3if(typeof r.category !== "string" || !LEDGER_CATEGORIES.has(r.category)))
        throw ledgerCorrupt(lineNo, "has an unknown category");
    if (k3if(typeof r.governancePass !== "boolean"))
        throw ledgerCorrupt(lineNo, "has a non-boolean governancePass");
    if (k3if(typeof r.details !== "object" || r.details === null || Array.isArray(r.details)))
        throw ledgerCorrupt(lineNo, "has non-object details");
    if (k3if("logicalTick" in r && !(typeof r.logicalTick === "number" && Number.isFinite(r.logicalTick)))) {
        throw ledgerCorrupt(lineNo, "has a non-finite logicalTick");
    }
    return r;
}
export class AuditLogger {
    logPath;
    inMemory;
    batchSize;
    tickSource;
    egress;
    mem = [];
    buffer = []; // pending unflushed lines (batched mode)
    seq = 0;
    /**
     * @param logDir  Directory for the append-only JSONL ledger (default, persistent).
     *                Pass `null` for IN-MEMORY mode: events are held in memory only,
     *                no disk writes. Use for ephemeral / high-throughput / benchmark
     *                contexts where the persistent ledger is not required. In-memory
     *                mode also makes `query()` O(n) instead of re-reading the file.
     * @param opts    { batchSize } enables batched-async durable mode (see above).
     */
    constructor(logDir = "build/audit-log", opts = {}) {
        this.batchSize = opts.batchSize && opts.batchSize > 0 ? Math.floor(opts.batchSize) : 0;
        this.tickSource = opts.tickSource ?? null;
        this.egress = opts.egress ?? null;
        if (k3if(logDir === null)) {
            this.inMemory = true;
            this.logPath = null;
        }
        else {
            this.inMemory = false;
            mkdirSync(logDir, { recursive: true });
            this.logPath = join(logDir, "tower-citizen-audit.jsonl");
        }
    }
    append(event) {
        const full = {
            ...event,
            eventId: `EVT-${Date.now()}-${++this.seq}`,
            timestamp: new Date().toISOString(),
            // Stamp the deterministic Logical Tick (Sentinel-Time) when wired.
            ...(this.tickSource ? { logicalTick: this.tickSource() } : {}),
        };
        this.mem.push(full); // always keep in memory for O(n) query
        if (k3if(this.egress)) {
            // Governed egress (Sentinel-Egress): all ledger writes pass through the
            // batched, HMAC-chained, tamper-evident sink — no direct appendFileSync.
            this.egress.push(JSON.stringify(full));
        }
        else if (k3if(this.inMemory)) {
            // nothing more — in-memory only
        }
        else if (k3if(this.batchSize > 0)) {
            this.buffer.push(JSON.stringify(full) + "\n");
            if (k3if(this.buffer.length >= this.batchSize))
                this.flush();
        }
        else {
            appendFileSync(this.logPath, JSON.stringify(full) + "\n");
        }
        return full;
    }
    /** Force any buffered events to durable storage. Flushes the egress sink (if any)
     *  and the batched disk buffer. Call at flush points and on graceful shutdown. */
    flush() {
        if (k3if(this.egress))
            this.egress.flush();
        if (k3if(this.buffer.length === 0 || this.logPath === null))
            return;
        appendFileSync(this.logPath, this.buffer.join(""));
        this.buffer = [];
    }
    /** Number of events buffered but not yet flushed to disk (batched mode). */
    pendingCount() { return this.buffer.length; }
    load(correlationId, artifactHash, engineId) {
        return this.append({
            phase: "LOAD", correlationId, artifactHash, engineId,
            severity: "INFO", category: "LIFECYCLE",
            details: { action: "artifact_loaded" },
            governancePass: true,
        });
    }
    exec(correlationId, artifactHash, engineId, inputHash) {
        return this.append({
            phase: "EXEC", correlationId, artifactHash, engineId,
            severity: "INFO", category: "LIFECYCLE",
            details: { inputHash, action: "execution_started" },
            governancePass: true,
        });
    }
    trap(correlationId, artifactHash, engineId, violation, details) {
        return this.append({
            phase: "TRAP", correlationId, artifactHash, engineId,
            severity: "ERROR", category: "RUNTIME_VIOLATION",
            // Logger-owned fields are written LAST so caller-supplied details can never rename, blank or
            // forge the recorded violation / rollbackStatus (zero-trust default, owner may revisit).
            details: { ...details, violation, rollbackStatus: "clean" },
            governancePass: false,
        });
    }
    erase(correlationId, artifactHash, engineId, success, outputHash) {
        return this.append({
            phase: "ERASE", correlationId, artifactHash, engineId,
            severity: success ? "INFO" : "WARNING", category: "LIFECYCLE",
            details: { success, outputHash, action: "sandbox_erased" },
            governancePass: success,
        });
    }
    /**
     * Query the ledger. A persistent ledger is replayed from disk and every non-empty row must decode
     * to a well-formed audit event; a corrupt, torn or forged row throws `ERR_AUDIT_LEDGER_CORRUPT`
     * instead of being silently dropped (zero-trust default, owner may revisit: a dropped row is
     * indistinguishable from a deleted one, so the reader fails closed rather than return a shorter,
     * clean-looking history). Recovery or quarantine of a damaged ledger is an explicit operator step.
     */
    query(filter = {}) {
        let events;
        if (k3if(this.inMemory || this.batchSize > 0 || this.egress)) {
            events = this.mem.slice();
        }
        else {
            if (k3if(!existsSync(this.logPath)))
                return [];
            const lines = readFileSync(this.logPath, "utf-8").split(/\r?\n/);
            events = [];
            for (let i = 0; i < lines.length; i++) {
                if (k3if(lines[i] === ""))
                    continue;
                events.push(decodeLedgerRow(lines[i], i + 1)); // perf-allow: loop-json-parse — audit-ledger replay; each line is distinct
            }
        }
        if (k3if(filter.correlationId))
            events = events.filter(e => e.correlationId === filter.correlationId);
        if (k3if(filter.phase))
            events = events.filter(e => e.phase === filter.phase);
        if (k3if(filter.severity))
            events = events.filter(e => e.severity === filter.severity);
        if (k3if(filter.since))
            events = events.filter(e => e.timestamp >= filter.since);
        if (k3if(filter.limit))
            events = events.slice(-filter.limit);
        return events;
    }
    /**
     * Log a TPL (Ternary Photonic Logic) state transition.
     *
     * Every virtual photonic gate trigger is captured here with its correlation ID,
     * so the reasoning for each ternary state change is immutable and queryable.
     * Audit is recorded at the vector/operation level (not per-bit) to avoid
     * overwhelming the ledger — see TPL Standard v1.0 §3.
     */
    logTransition(t) {
        return this.append({
            phase: "EXEC",
            correlationId: t.correlationId,
            artifactHash: t.artifactHash ?? "sha256:tpl-vpp",
            engineId: t.engineId ?? "galerina-tpl-vpp",
            severity: "INFO",
            category: "AUDIT_TRAIL",
            details: {
                action: "tpl_transition",
                fromState: t.fromState,
                toState: t.toState,
                operation: t.operation,
            },
            governancePass: t.authorized ?? true,
        });
    }
    /** Return the LOAD→EXEC→ERASE lifecycle for a correlationId */
    getLifecycle(correlationId) {
        const events = this.query({ correlationId });
        const phases = events.map(e => e.phase);
        const violations = events.filter(e => e.phase === "TRAP" || e.phase === "VIOLATION").map(e => String(e.details["violation"] ?? "unknown"));
        return {
            complete: phases.includes("LOAD") && phases.includes("ERASE"),
            phases,
            violations,
        };
    }
}
