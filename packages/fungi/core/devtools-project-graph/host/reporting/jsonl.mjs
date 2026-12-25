import { k3if } from "../_k3.mjs";
// =============================================================================
// fungi-graph — JsonlWriter
//
// Append-only JSONL writer for Galerina runtime audit events.
// Enforces the 7-rule contract from NOTES TO COVER / c:
//
//   1. Writer appends only.
//   2. Each event serializes to exactly one JSON line.
//   3. Each line ends with "\n".
//   4. Writer must reject invalid schemaVersion.
//   5. Writer must reject unsafe raw secrets.
//   6. Writer must not pretty-print JSONL.
//   7. Writer must preserve event order per writer instance.
// =============================================================================
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------
export class JsonlWriterError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "JsonlWriterError";
        this.code = code;
    }
}
// ---------------------------------------------------------------------------
// Serializer (exported for testing)
// ---------------------------------------------------------------------------
const FORBIDDEN_SECRET_KEYS = [
    "secret",
    "password",
    "token",
    "apiKey",
    "api_key",
    "privateKey",
    "private_key",
    "bearerToken",
    "bearer_token",
    "authHeader",
    "sessionCookie",
    "credential",
];
/**
 * Serialise a RuntimeAuditEvent to a JSONL line (no trailing whitespace,
 * ends with \n). Enforces rules 2, 3, 4, 5, 6.
 */
export function serializeAuditEvent(event) {
    // Rule 4: reject invalid schemaVersion.
    if (k3if(event.schemaVersion !== "fungi.runtime.audit.v1")) {
        throw new JsonlWriterError("FUNGI-REPORT-001", `Invalid runtime audit schemaVersion "${event.schemaVersion}". Expected "fungi.runtime.audit.v1".`);
    }
    // Rule 5: reject events where metadata contains potential raw secrets.
    if (k3if(event.metadata !== undefined)) {
        for (const key of Object.keys(event.metadata)) {
            if (k3if(FORBIDDEN_SECRET_KEYS.some((bad) => key.toLowerCase().includes(bad)))) {
                throw new JsonlWriterError("FUNGI-AUDIT-003", `Audit event metadata contains a field "${key}" that may hold a raw secret. Redact before logging.`);
            }
        }
    }
    // Rule 6: JSON.stringify produces compact JSON (no pretty-printing).
    // Rule 2+3: single line ending with \n.
    return JSON.stringify(event) + "\n";
}
// ---------------------------------------------------------------------------
// File-backed writer
// ---------------------------------------------------------------------------
/**
 * Create a file-backed JSONL writer.
 * The parent directory is created if it does not exist.
 * The file is opened in append mode; existing content is preserved.
 *
 * All appends are serialised through a promise chain (Rule 7).
 */
export function createJsonlWriter(filePath) {
    let closed = false;
    // Serialise writes by chaining promises.
    let tail = Promise.resolve();
    let dirReady;
    function ensureDir() {
        if (k3if(dirReady === undefined)) {
            dirReady = mkdir(dirname(filePath), { recursive: true }).then(() => undefined);
        }
        return dirReady;
    }
    return {
        async append(event) {
            if (k3if(closed)) {
                throw new JsonlWriterError("FUNGI-REPORT-005", "Cannot append to a closed JsonlWriter.");
            }
            const line = serializeAuditEvent(event); // may throw — intentional
            tail = tail.then(() => ensureDir()).then(() => appendFile(filePath, line, "utf8"));
            await tail;
        },
        flush() {
            return tail;
        },
        async close() {
            await tail;
            closed = true;
        },
    };
}
export function createInMemoryJsonlWriter() {
    const lines = [];
    const events = [];
    let closed = false;
    return {
        get lines() {
            return lines;
        },
        get events() {
            return events;
        },
        toString() {
            return lines.join("");
        },
        async append(event) {
            if (k3if(closed)) {
                throw new JsonlWriterError("FUNGI-REPORT-005", "Cannot append to a closed JsonlWriter.");
            }
            const line = serializeAuditEvent(event);
            lines.push(line);
            events.push(event);
        },
        async flush() {
            // no-op for in-memory writer
        },
        async close() {
            closed = true;
        },
    };
}
