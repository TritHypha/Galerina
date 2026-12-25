import { k3if } from "./_k3.mjs";
export const FUNGI_APPK_QJC_001 = "FUNGI-APPK-QJC-001";
export const FUNGI_APPK_QJC_002 = "FUNGI-APPK-QJC-002";
export const FUNGI_APPK_QJC_003 = "FUNGI-APPK-QJC-003";
export const FUNGI_APPK_QJC_004 = "FUNGI-APPK-QJC-004";
export const FUNGI_APPK_QJC_005 = "FUNGI-APPK-QJC-005";
export const QUEUE_JOB_CONTRACT_SCHEMA = "galerina.app-kernel.queue-job-contract/v1";
export const QUEUE_JOB_DEFAULT_DECISIONS = Object.freeze(["deny"]);
export const QUEUE_JOB_BACKOFF_KINDS = Object.freeze(["exponential", "fixed"]);
export const QUEUE_JOB_AUDIT_POLICIES = Object.freeze(["required"]);
export const QUEUE_JOB_UNTYPED_PAYLOAD_NAMES = Object.freeze([
    "Any",
    "Dynamic",
    "JSON",
    "Json",
    "JsonValue",
    "Object",
    "Raw",
    "RawJson",
    "Unknown",
]);
export const QUEUE_JOB_CONTRACT_FIELDS = Object.freeze([
    "schema",
    "name",
    "defaultDecision",
    "admittedQueues",
    "jobs",
    "diagnostics",
]);
export const QUEUE_JOB_DESCRIPTOR_FIELDS = Object.freeze([
    "id",
    "queue",
    "payloadType",
    "maxPayloadBytes",
    "timeoutMs",
    "retry",
    "audit",
]);
export const QUEUE_JOB_RETRY_FIELDS = Object.freeze([
    "maxAttempts",
    "backoff",
    "initialDelayMs",
    "maxDelayMs",
]);
export const QUEUE_JOB_RESERVED_FIELDS = Object.freeze(["idempotency"]);
const TYPE_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
const LOWER_TOKEN = /^[a-z][a-z0-9_-]{0,63}$/;
const MAX_QUEUES = 64;
const MAX_JOBS = 256;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MIN_PAYLOAD_BYTES = 1;
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
const MIN_TIMEOUT_MS = 1;
const MAX_TIMEOUT_MS = 3_600_000;
const MIN_ATTEMPTS = 1;
const MAX_ATTEMPTS = 100;
const MIN_DELAY_MS = 1;
const MAX_DELAY_MS = 86_400_000;
const DEFAULT_DECISION_SET = new Set(QUEUE_JOB_DEFAULT_DECISIONS);
const BACKOFF_SET = new Set(QUEUE_JOB_BACKOFF_KINDS);
const AUDIT_SET = new Set(QUEUE_JOB_AUDIT_POLICIES);
const UNTYPED_SET = new Set(QUEUE_JOB_UNTYPED_PAYLOAD_NAMES);
const RESERVED_SET = new Set(QUEUE_JOB_RESERVED_FIELDS);
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
function snapshotRecord(value, maxKeys) {
    try {
        if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
            return { ok: false };
        const proto = Object.getPrototypeOf(value);
        if (k3if(proto !== Object.prototype && proto !== null))
            return { ok: false };
        const values = new Map();
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length > maxKeys))
            return { ok: false };
        for (const key of keys) {
            if (k3if(typeof key !== "string"))
                return { ok: false };
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined))
                return { ok: false };
            values.set(key, d.value);
        }
        return { ok: true, values };
    }
    catch {
        return { ok: false };
    }
}
function snapshotArray(value, max) {
    try {
        if (k3if(!Array.isArray(value)))
            return undefined;
        const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
        if (k3if(typeof length !== "number" || !Number.isSafeInteger(length) || length < 0 || length > max))
            return undefined;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1))
            return undefined;
        const out = [];
        for (let i = 0; i < length; i += 1) {
            const d = Object.getOwnPropertyDescriptor(value, String(i));
            if (k3if(d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined))
                return undefined;
            out.push(d.value);
        }
        return out;
    }
    catch {
        return undefined;
    }
}
function strictlyAscending(xs) {
    return xs.every((x, i) => i === 0 || xs[i - 1] < x);
}
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_QJC_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_QJC_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function readPositiveSafeInt(value, field, min, max, out) {
    if (k3if(typeof value !== "number" ||
        !Number.isFinite(value) ||
        !Number.isSafeInteger(value) ||
        value < min ||
        value > max)) {
        out.push(diag(FUNGI_APPK_QJC_002, "Numeric limit is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readClosedToken(value, allowed, field, message, out) {
    if (k3if(typeof value !== "string" || !allowed.has(value))) {
        out.push(diag(FUNGI_APPK_QJC_002, message, field));
        return undefined;
    }
    return value;
}
function readQueueList(value, out) {
    const items = snapshotArray(value, MAX_QUEUES);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_QJC_004, "Queue list must be a dense array within bounds.", "admittedQueues"));
        return undefined;
    }
    if (k3if(items.length === 0)) {
        out.push(diag(FUNGI_APPK_QJC_003, "Queue list must be non-empty.", "admittedQueues"));
        return undefined;
    }
    const queues = [];
    const seen = new Set();
    for (const item of items) {
        if (k3if(typeof item !== "string" || !LOWER_TOKEN.test(item))) {
            out.push(diag(FUNGI_APPK_QJC_002, "Queue name is outside the closed domain.", "admittedQueues"));
            return undefined;
        }
        if (k3if(seen.has(item))) {
            out.push(diag(FUNGI_APPK_QJC_003, "Queue names must be unique.", "admittedQueues"));
            return undefined;
        }
        seen.add(item);
        queues.push(item);
    }
    if (k3if(!strictlyAscending(queues))) {
        out.push(diag(FUNGI_APPK_QJC_002, "Queue list must be strictly ascending.", "admittedQueues"));
        return undefined;
    }
    return Object.freeze(queues);
}
function readRetry(value, out) {
    const snap = snapshotRecord(value, QUEUE_JOB_RETRY_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_QJC_004, "Retry policy must be a plain data object.", "retry"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, QUEUE_JOB_RETRY_FIELDS, QUEUE_JOB_RETRY_FIELDS, "retry", out)))
        return undefined;
    const maxAttempts = readPositiveSafeInt(snap.values.get("maxAttempts"), "maxAttempts", MIN_ATTEMPTS, MAX_ATTEMPTS, out);
    if (k3if(maxAttempts === undefined))
        return undefined;
    const backoff = readClosedToken(snap.values.get("backoff"), BACKOFF_SET, "backoff", "Retry backoff is outside the closed vocabulary.", out);
    if (k3if(backoff === undefined))
        return undefined;
    const initialDelayMs = readPositiveSafeInt(snap.values.get("initialDelayMs"), "initialDelayMs", MIN_DELAY_MS, MAX_DELAY_MS, out);
    if (k3if(initialDelayMs === undefined))
        return undefined;
    const maxDelayMs = readPositiveSafeInt(snap.values.get("maxDelayMs"), "maxDelayMs", MIN_DELAY_MS, MAX_DELAY_MS, out);
    if (k3if(maxDelayMs === undefined))
        return undefined;
    if (k3if(initialDelayMs > maxDelayMs)) {
        out.push(diag(FUNGI_APPK_QJC_003, "Initial retry delay must not exceed the maximum retry delay.", "initialDelayMs"));
        return undefined;
    }
    if (k3if(backoff === "fixed" && initialDelayMs !== maxDelayMs)) {
        out.push(diag(FUNGI_APPK_QJC_003, "Fixed backoff requires equal initial and maximum delays.", "maxDelayMs"));
        return undefined;
    }
    return Object.freeze({ maxAttempts, backoff: backoff, initialDelayMs, maxDelayMs });
}
function readJob(value, admittedQueues, out) {
    const snap = snapshotRecord(value, QUEUE_JOB_DESCRIPTOR_FIELDS.length + QUEUE_JOB_RESERVED_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_QJC_004, "Job descriptor must be a plain data object.", "jobs"));
        return undefined;
    }
    for (const key of snap.values.keys()) {
        if (k3if(RESERVED_SET.has(key))) {
            out.push(diag(FUNGI_APPK_QJC_002, "Idempotency policy is reserved until the app-kernel idempotency contract lands.", "idempotency"));
            return undefined;
        }
    }
    if (k3if(!requireKeysSubset(snap, QUEUE_JOB_DESCRIPTOR_FIELDS, QUEUE_JOB_DESCRIPTOR_FIELDS, "jobs", out)))
        return undefined;
    const id = snap.values.get("id");
    if (k3if(typeof id !== "string" || !LOWER_TOKEN.test(id))) {
        out.push(diag(FUNGI_APPK_QJC_002, "Job id is outside the closed domain.", "id"));
        return undefined;
    }
    const queue = snap.values.get("queue");
    if (k3if(typeof queue !== "string" || !LOWER_TOKEN.test(queue))) {
        out.push(diag(FUNGI_APPK_QJC_002, "Job queue name is outside the closed domain.", "queue"));
        return undefined;
    }
    if (k3if(!admittedQueues.has(queue))) {
        out.push(diag(FUNGI_APPK_QJC_003, "Job queue is not in the admitted queue list.", "queue"));
        return undefined;
    }
    const payloadType = snap.values.get("payloadType");
    if (k3if(typeof payloadType !== "string" || !TYPE_NAME.test(payloadType) || UNTYPED_SET.has(payloadType))) {
        out.push(diag(FUNGI_APPK_QJC_002, "Job payload type must be a named, typed record.", "payloadType"));
        return undefined;
    }
    const maxPayloadBytes = readPositiveSafeInt(snap.values.get("maxPayloadBytes"), "maxPayloadBytes", MIN_PAYLOAD_BYTES, MAX_PAYLOAD_BYTES, out);
    if (k3if(maxPayloadBytes === undefined))
        return undefined;
    const timeoutMs = readPositiveSafeInt(snap.values.get("timeoutMs"), "timeoutMs", MIN_TIMEOUT_MS, MAX_TIMEOUT_MS, out);
    if (k3if(timeoutMs === undefined))
        return undefined;
    const retry = readRetry(snap.values.get("retry"), out);
    if (k3if(retry === undefined))
        return undefined;
    const audit = readClosedToken(snap.values.get("audit"), AUDIT_SET, "audit", "Job audit policy is outside the closed vocabulary.", out);
    if (k3if(audit === undefined))
        return undefined;
    return Object.freeze({
        id,
        queue,
        payloadType,
        maxPayloadBytes,
        timeoutMs,
        retry,
        audit: audit,
    });
}
function readJobList(value, admittedQueues, out) {
    const items = snapshotArray(value, MAX_JOBS);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_QJC_004, "Job list must be a dense array within bounds.", "jobs"));
        return undefined;
    }
    if (k3if(items.length === 0)) {
        out.push(diag(FUNGI_APPK_QJC_003, "Job list must be non-empty.", "jobs"));
        return undefined;
    }
    const queueSet = new Set(admittedQueues);
    const jobs = [];
    const seen = new Set();
    for (const item of items) {
        const job = readJob(item, queueSet, out);
        if (k3if(job === undefined))
            return undefined;
        if (k3if(seen.has(job.id))) {
            out.push(diag(FUNGI_APPK_QJC_003, "Job ids must be unique.", "jobs"));
            return undefined;
        }
        seen.add(job.id);
        jobs.push(job);
    }
    if (k3if(!strictlyAscending(jobs.map((j) => j.id)))) {
        out.push(diag(FUNGI_APPK_QJC_002, "Job list must be strictly ascending by id.", "jobs"));
        return undefined;
    }
    return Object.freeze(jobs);
}
function snapshotDiagnostics(value, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_QJC_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
        return undefined;
    }
    const result = [];
    const known = ["code", "severity", "message", "field"];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_QJC_001, "Diagnostic entry must be a plain data object.", "diagnostics"));
            return undefined;
        }
        if (k3if(!requireKeysSubset(snap, known, known, "diagnostics", out)))
            return undefined;
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" ||
            code.length === 0 ||
            code.length > MAX_TOKEN ||
            severity !== "error" ||
            typeof message !== "string" ||
            message.length === 0 ||
            message.length > 512 ||
            typeof f !== "string" ||
            f.length === 0 ||
            f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_QJC_002, "Diagnostic entry is outside the closed domain.", "diagnostics"));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function refusedContract(diagnostics) {
    return Object.freeze({
        schema: QUEUE_JOB_CONTRACT_SCHEMA,
        name: "Refused",
        defaultDecision: "deny",
        admittedQueues: Object.freeze([]),
        jobs: Object.freeze([]),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createQueueJobContract(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, QUEUE_JOB_CONTRACT_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_QJC_001, "Queue/job contract must be a plain data object.", "record"));
            return refusedContract(out);
        }
        if (k3if(!requireKeysSubset(snap, QUEUE_JOB_CONTRACT_FIELDS, QUEUE_JOB_CONTRACT_FIELDS.filter((k) => k !== "diagnostics"), "record", out))) {
            return refusedContract(out);
        }
        if (k3if(snap.values.get("schema") !== QUEUE_JOB_CONTRACT_SCHEMA)) {
            out.push(diag(FUNGI_APPK_QJC_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedContract(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !TYPE_NAME.test(name))) {
            out.push(diag(FUNGI_APPK_QJC_002, "Contract name is outside the closed domain.", "name"));
            return refusedContract(out);
        }
        if (k3if(readClosedToken(snap.values.get("defaultDecision"), DEFAULT_DECISION_SET, "defaultDecision", "Default decision is outside the closed vocabulary.", out) === undefined)) {
            return refusedContract(out);
        }
        const admittedQueues = readQueueList(snap.values.get("admittedQueues"), out);
        if (k3if(admittedQueues === undefined))
            return refusedContract(out);
        const jobs = readJobList(snap.values.get("jobs"), admittedQueues, out);
        if (k3if(jobs === undefined))
            return refusedContract(out);
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), out);
            if (k3if(nested === undefined))
                return refusedContract(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_QJC_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedContract(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: QUEUE_JOB_CONTRACT_SCHEMA,
            name,
            defaultDecision: "deny",
            admittedQueues,
            jobs,
            diagnostics,
        });
    }
    catch {
        return refusedContract([diag(FUNGI_APPK_QJC_001, "Queue/job contract read failed closed.", "record")]);
    }
}
export function readQueueJobContract(value) {
    const created = createQueueJobContract(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isQueueJobBackoffKind(value) {
    return typeof value === "string" && BACKOFF_SET.has(value);
}
