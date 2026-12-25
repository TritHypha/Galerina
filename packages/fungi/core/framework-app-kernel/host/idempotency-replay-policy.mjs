import { k3if, idempotencyPolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_IDR_001 = "FUNGI-APPK-IDR-001";
export const FUNGI_APPK_IDR_002 = "FUNGI-APPK-IDR-002";
export const FUNGI_APPK_IDR_003 = "FUNGI-APPK-IDR-003";
export const FUNGI_APPK_IDR_004 = "FUNGI-APPK-IDR-004";
export const FUNGI_APPK_IDR_005 = "FUNGI-APPK-IDR-005";
export const IDEMPOTENCY_REPLAY_POLICY_SCHEMA = "galerina.app-kernel.idempotency-replay-policy/v1";
export const IDEMPOTENCY_MUTATING_METHODS = Object.freeze(["required"]);
export const IDEMPOTENCY_MISSING_KEY = Object.freeze(["reject"]);
export const IDEMPOTENCY_ON_DUPLICATE = Object.freeze(["reject"]);
export const IDEMPOTENCY_RESERVED_ON_DUPLICATE = Object.freeze(["replay"]);
export const IDEMPOTENCY_STORE_FAILURE = Object.freeze(["reject"]);
export const IDEMPOTENCY_CLAIM = Object.freeze(["atomic"]);
export const IDEMPOTENCY_CLAIM_AFTER_GATES = Object.freeze(["required"]);
export const IDEMPOTENCY_SCOPE = Object.freeze(["route"]);
export const IDEMPOTENCY_ECHO_KEY = Object.freeze(["deny"]);
export const IDEMPOTENCY_TTL_SECONDS_MAX = 604_800;
export const IDEMPOTENCY_MAX_KEY_BYTES_MAX = 1024;
export const IDEMPOTENCY_REPLAY_POLICY_FIELDS = Object.freeze([
    "schema",
    "name",
    "mutatingMethods",
    "header",
    "ttlSeconds",
    "maxKeyBytes",
    "missingKey",
    "onDuplicate",
    "storeFailure",
    "claim",
    "claimAfterGates",
    "scope",
    "echoKey",
    "diagnostics",
]);
const isTypeName = (s) => evalSliceK3(idempotencyPolicy, "isTypeNameK3", s, 64) === 1;
const isHeaderToken = (s) => evalSliceK3(idempotencyPolicy, "isHttpHeaderTokenK3", s, 64) === 1;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const CLOSED = Object.freeze([
    ["mutatingMethods", "required"],
    ["missingKey", "reject"],
    ["onDuplicate", "reject"],
    ["storeFailure", "reject"],
    ["claim", "atomic"],
    ["claimAfterGates", "required"],
    ["scope", "route"],
    ["echoKey", "deny"],
]);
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
function readBoundedInt(value, field, verdictFn, out) {
    if (k3if(typeof value !== "number" || !Number.isSafeInteger(value) || value < -2147483648 || value > 2147483647 || verdictFn(value) !== 1)) {
        out.push(diag(FUNGI_APPK_IDR_002, "Numeric limit is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function snapshotDiagnostics(value, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_IDR_004, "Diagnostics must be a dense array within bounds.", "diagnostics"));
        return undefined;
    }
    const result = [];
    const known = new Set(["code", "severity", "message", "field"]);
    for (const item of items) {
        const snap = snapshotRecord(item, 4);
        if (k3if(!snap.ok || snap.values.size !== 4 || [...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_IDR_004, "Diagnostic entry must be a closed plain data object.", "diagnostics"));
            return undefined;
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN ||
            severity !== "error" ||
            typeof message !== "string" || message.length === 0 || message.length > 512 ||
            typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_IDR_004, "Diagnostic entry is outside the closed domain.", "diagnostics"));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function refusedPolicy(diagnostics) {
    return Object.freeze({
        schema: IDEMPOTENCY_REPLAY_POLICY_SCHEMA,
        name: "Refused",
        mutatingMethods: "required",
        header: "Idempotency-Key",
        ttlSeconds: 1,
        maxKeyBytes: 1,
        missingKey: "reject",
        onDuplicate: "reject",
        storeFailure: "reject",
        claim: "atomic",
        claimAfterGates: "required",
        scope: "route",
        echoKey: "deny",
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createIdempotencyReplayPolicy(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, IDEMPOTENCY_REPLAY_POLICY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_IDR_001, "Idempotency replay policy must be a plain data object.", "record"));
            return refusedPolicy(out);
        }
        const allowed = new Set(IDEMPOTENCY_REPLAY_POLICY_FIELDS);
        for (const key of snap.values.keys()) {
            if (k3if(!allowed.has(key))) {
                out.push(diag(FUNGI_APPK_IDR_001, "Record has a key outside the closed shape.", "record"));
                return refusedPolicy(out);
            }
        }
        for (const key of IDEMPOTENCY_REPLAY_POLICY_FIELDS) {
            if (k3if(key !== "diagnostics" && !snap.values.has(key))) {
                out.push(diag(FUNGI_APPK_IDR_001, "Record is missing a required field.", key));
                return refusedPolicy(out);
            }
        }
        if (k3if(snap.values.get("schema") !== IDEMPOTENCY_REPLAY_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_IDR_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedPolicy(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !isTypeName(name))) {
            out.push(diag(FUNGI_APPK_IDR_002, "Policy name is outside the closed domain.", "name"));
            return refusedPolicy(out);
        }
        const header = snap.values.get("header");
        if (k3if(typeof header !== "string" || !isHeaderToken(header))) {
            out.push(diag(FUNGI_APPK_IDR_003, "Header must be an HTTP token of at most 64 characters.", "header"));
            return refusedPolicy(out);
        }
        const ttlSeconds = readBoundedInt(snap.values.get("ttlSeconds"), "ttlSeconds", idempotencyPolicy.ttlSecondsVerdictK3, out);
        if (k3if(ttlSeconds === undefined))
            return refusedPolicy(out);
        const maxKeyBytes = readBoundedInt(snap.values.get("maxKeyBytes"), "maxKeyBytes", idempotencyPolicy.maxKeyBytesVerdictK3, out);
        if (k3if(maxKeyBytes === undefined))
            return refusedPolicy(out);
        for (const [field, only] of CLOSED) {
            const v = snap.values.get(field);
            if (k3if(field === "onDuplicate")) {
                const dupCode = v === "reject" ? 1 : v === "replay" ? 2 : 0;
                const dupVerdict = idempotencyPolicy.duplicateModeVerdictK3(dupCode);
                if (k3if(dupVerdict === -1)) {
                    out.push(diag(FUNGI_APPK_IDR_002, "Duplicate replay is reserved until response replay is implemented.", field));
                    return refusedPolicy(out);
                }
                if (k3if(dupVerdict !== 1)) {
                    out.push(diag(FUNGI_APPK_IDR_002, "Behaviour value is outside the closed vocabulary.", field));
                    return refusedPolicy(out);
                }
                continue;
            }
            if (k3if(v !== only)) {
                out.push(diag(FUNGI_APPK_IDR_002, "Behaviour value is outside the closed vocabulary.", field));
                return refusedPolicy(out);
            }
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), out);
            if (k3if(nested === undefined))
                return refusedPolicy(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_IDR_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedPolicy(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: IDEMPOTENCY_REPLAY_POLICY_SCHEMA,
            name,
            mutatingMethods: "required",
            header,
            ttlSeconds,
            maxKeyBytes,
            missingKey: "reject",
            onDuplicate: "reject",
            storeFailure: "reject",
            claim: "atomic",
            claimAfterGates: "required",
            scope: "route",
            echoKey: "deny",
            diagnostics,
        });
    }
    catch {
        return refusedPolicy([diag(FUNGI_APPK_IDR_001, "Idempotency replay policy read failed closed.", "record")]);
    }
}
export function readIdempotencyReplayPolicy(value) {
    const created = createIdempotencyReplayPolicy(value);
    if (k3if(created.diagnostics.length > 0))
        return { ok: false, diagnostics: created.diagnostics };
    return { ok: true, value: created };
}
