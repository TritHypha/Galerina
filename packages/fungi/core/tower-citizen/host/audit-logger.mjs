import { k3if } from "./_k3.mjs";
import { existsSync, mkdirSync, appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
const LEDGER_PHASES = new Set(["LOAD", "EXEC", "ERASE", "TRAP", "VIOLATION"]);
const LEDGER_SEVERITIES = new Set(["INFO", "WARNING", "ERROR", "CRITICAL"]);
const LEDGER_CATEGORIES = new Set(["LIFECYCLE", "RUNTIME_VIOLATION", "GOVERNANCE_DENIED", "AUDIT_TRAIL", "RESOURCE_LIMIT"]);
function ledgerCorrupt(lineNo, why) {
    return new Error(`ERR_AUDIT_LEDGER_CORRUPT: ledger row ${lineNo} ${why}; refusing to replay a ledger with a dropped or forged row`);
}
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
    buffer = [];
    seq = 0;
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
            ...(this.tickSource ? { logicalTick: this.tickSource() } : {}),
        };
        this.mem.push(full);
        if (k3if(this.egress)) {
            this.egress.push(JSON.stringify(full));
        }
        else if (k3if(this.inMemory)) {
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
    flush() {
        if (k3if(this.egress))
            this.egress.flush();
        if (k3if(this.buffer.length === 0 || this.logPath === null))
            return;
        appendFileSync(this.logPath, this.buffer.join(""));
        this.buffer = [];
    }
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
                events.push(decodeLedgerRow(lines[i], i + 1));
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
