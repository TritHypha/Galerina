import { k3if, rateLimitPolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_RLW_001 = "FUNGI-APPK-RLW-001";
export const FUNGI_APPK_RLW_002 = "FUNGI-APPK-RLW-002";
export const FUNGI_APPK_RLW_003 = "FUNGI-APPK-RLW-003";
export const FUNGI_APPK_RLW_004 = "FUNGI-APPK-RLW-004";
export const FUNGI_APPK_RLW_005 = "FUNGI-APPK-RLW-005";
export const RATE_LIMIT_WORKLOAD_POLICY_SCHEMA = "galerina.app-kernel.rate-limit-workload-policy/v1";
export const RATE_LIMIT_DEFAULT_DECISIONS = Object.freeze(["deny"]);
export const RATE_LIMIT_KEY_KINDS = Object.freeze([
    "principal",
    "route",
    "principal_route",
]);
export const RATE_LIMIT_WORKLOAD_POLICY_FIELDS = Object.freeze([
    "schema",
    "name",
    "defaultDecision",
    "admittedKeyKinds",
    "rules",
    "workload",
    "diagnostics",
]);
export const RATE_LIMIT_RULE_FIELDS = Object.freeze([
    "id",
    "keyKind",
    "windowMs",
    "maxRequests",
]);
export const WORKLOAD_CONTROL_FIELDS = Object.freeze([
    "maxConcurrent",
    "maxQueueDepth",
    "maxRequestDurationMs",
]);
const isTypeName = (s) => evalSliceK3(rateLimitPolicy, "isTypeNameK3", s, 64) === 1;
const isRuleId = (s) => evalSliceK3(rateLimitPolicy, "isRuleIdK3", s, 64) === 1;
const KEY_KIND_CODES = Object.freeze({ principal: 1, route: 2, principal_route: 3 });
const MAX_RULES = 64;
const MAX_KEY_KINDS = RATE_LIMIT_KEY_KINDS.length;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MIN_WINDOW_MS = 1;
const MAX_WINDOW_MS = 86_400_000;
const MIN_MAX_REQUESTS = 1;
const MAX_MAX_REQUESTS = 1_000_000;
const MIN_CONCURRENT = 1;
const MAX_CONCURRENT = 100_000;
const MIN_QUEUE_DEPTH = 1;
const MAX_QUEUE_DEPTH = 1_000_000;
const MIN_DURATION_MS = 1;
const MAX_DURATION_MS = 3_600_000;
const DEFAULT_SET = new Set(RATE_LIMIT_DEFAULT_DECISIONS);
const KEY_KIND_SET = new Set(RATE_LIMIT_KEY_KINDS);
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
            out.push(diag(FUNGI_APPK_RLW_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_RLW_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function readPositiveSafeInt(value, field, verdictFn, out) {
    if (k3if(typeof value !== "number" ||
        !Number.isFinite(value) ||
        !Number.isSafeInteger(value) ||
        value < -2147483648 ||
        value > 2147483647 ||
        verdictFn(value) !== 1)) {
        out.push(diag(FUNGI_APPK_RLW_002, "Numeric ceiling is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readKeyKindList(value, field, out) {
    const items = snapshotArray(value, MAX_KEY_KINDS);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RLW_004, "Key-kind list must be a dense array within bounds.", field));
        return undefined;
    }
    if (k3if(items.length === 0)) {
        out.push(diag(FUNGI_APPK_RLW_003, "Key-kind list must be non-empty.", field));
        return undefined;
    }
    const kinds = [];
    const seen = new Set();
    for (const item of items) {
        if (k3if(typeof item !== "string" || !KEY_KIND_SET.has(item))) {
            out.push(diag(FUNGI_APPK_RLW_002, "Key kind is outside the closed vocabulary.", field));
            return undefined;
        }
        if (k3if(seen.has(item))) {
            out.push(diag(FUNGI_APPK_RLW_003, "Key kinds must be unique.", field));
            return undefined;
        }
        seen.add(item);
        kinds.push(item);
    }
    if (k3if(!strictlyAscending(kinds))) {
        out.push(diag(FUNGI_APPK_RLW_002, "Key-kind list must be strictly ascending.", field));
        return undefined;
    }
    return Object.freeze(kinds);
}
function snapshotDiagnostics(value, field, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RLW_001, "Diagnostics must be a dense array within bounds.", field));
        return undefined;
    }
    const result = [];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RLW_001, "Diagnostic entry must be a plain data object.", field));
            return undefined;
        }
        const known = new Set(["code", "severity", "message", "field"]);
        if (k3if([...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_RLW_001, "Diagnostic entry has a key outside the closed shape.", field));
            return undefined;
        }
        for (const req of known) {
            if (k3if(!snap.values.has(req))) {
                out.push(diag(FUNGI_APPK_RLW_001, "Diagnostic entry is missing a required field.", field));
                return undefined;
            }
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_RLW_002, "Diagnostic code is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(severity !== "error")) {
            out.push(diag(FUNGI_APPK_RLW_002, "Diagnostic severity is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof message !== "string" || message.length === 0 || message.length > 512)) {
            out.push(diag(FUNGI_APPK_RLW_002, "Diagnostic message is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_RLW_002, "Diagnostic field is outside the closed domain.", field));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function readRule(value, admitted, out) {
    const snap = snapshotRecord(value, RATE_LIMIT_RULE_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_RLW_004, "Rate-limit rule must be a plain data object.", "rules"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, RATE_LIMIT_RULE_FIELDS, ["id", "keyKind", "windowMs", "maxRequests"], "rules", out))) {
        return undefined;
    }
    const id = snap.values.get("id");
    if (k3if(typeof id !== "string" || !isRuleId(id))) {
        out.push(diag(FUNGI_APPK_RLW_002, "Rule id is outside the closed domain.", "id"));
        return undefined;
    }
    const keyKind = snap.values.get("keyKind");
    if (k3if(typeof keyKind !== "string" || !KEY_KIND_SET.has(keyKind))) {
        out.push(diag(FUNGI_APPK_RLW_002, "Key kind is outside the closed vocabulary.", "keyKind"));
        return undefined;
    }
    if (k3if(rateLimitPolicy.keyKindAdmittedK3(admitted.has("principal") ? 1 : 0, admitted.has("route") ? 1 : 0, admitted.has("principal_route") ? 1 : 0, KEY_KIND_CODES[keyKind] ?? 0) !== 1)) {
        out.push(diag(FUNGI_APPK_RLW_003, "Rule keyKind must be a member of admittedKeyKinds.", "keyKind"));
        return undefined;
    }
    const windowMs = readPositiveSafeInt(snap.values.get("windowMs"), "windowMs", rateLimitPolicy.windowMsVerdictK3, out);
    if (k3if(windowMs === undefined))
        return undefined;
    const maxRequests = readPositiveSafeInt(snap.values.get("maxRequests"), "maxRequests", rateLimitPolicy.maxRequestsVerdictK3, out);
    if (k3if(maxRequests === undefined))
        return undefined;
    return Object.freeze({
        id,
        keyKind: keyKind,
        windowMs,
        maxRequests,
    });
}
function readWorkload(value, out) {
    const snap = snapshotRecord(value, WORKLOAD_CONTROL_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_RLW_004, "Workload control must be a plain data object.", "workload"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, WORKLOAD_CONTROL_FIELDS, ["maxConcurrent", "maxQueueDepth", "maxRequestDurationMs"], "workload", out))) {
        return undefined;
    }
    const maxConcurrent = readPositiveSafeInt(snap.values.get("maxConcurrent"), "maxConcurrent", rateLimitPolicy.maxConcurrentVerdictK3, out);
    if (k3if(maxConcurrent === undefined))
        return undefined;
    const maxQueueDepth = readPositiveSafeInt(snap.values.get("maxQueueDepth"), "maxQueueDepth", rateLimitPolicy.maxQueueDepthVerdictK3, out);
    if (k3if(maxQueueDepth === undefined))
        return undefined;
    const maxRequestDurationMs = readPositiveSafeInt(snap.values.get("maxRequestDurationMs"), "maxRequestDurationMs", rateLimitPolicy.maxRequestDurationMsVerdictK3, out);
    if (k3if(maxRequestDurationMs === undefined))
        return undefined;
    return Object.freeze({ maxConcurrent, maxQueueDepth, maxRequestDurationMs });
}
function refusedPolicy(diagnostics) {
    return Object.freeze({
        schema: RATE_LIMIT_WORKLOAD_POLICY_SCHEMA,
        name: "Refused",
        defaultDecision: "deny",
        admittedKeyKinds: Object.freeze([]),
        rules: Object.freeze([]),
        workload: Object.freeze({ maxConcurrent: 1, maxQueueDepth: 1, maxRequestDurationMs: 1 }),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createRateLimitWorkloadPolicy(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, RATE_LIMIT_WORKLOAD_POLICY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RLW_001, "Rate-limit workload policy must be a plain data object.", "record"));
            return refusedPolicy(out);
        }
        if (k3if(!requireKeysSubset(snap, RATE_LIMIT_WORKLOAD_POLICY_FIELDS, ["schema", "name", "defaultDecision", "admittedKeyKinds", "rules", "workload"], "record", out))) {
            return refusedPolicy(out);
        }
        const schema = snap.values.get("schema");
        if (k3if(schema !== RATE_LIMIT_WORKLOAD_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_RLW_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedPolicy(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !isTypeName(name))) {
            out.push(diag(FUNGI_APPK_RLW_002, "Policy name is outside the closed domain.", "name"));
            return refusedPolicy(out);
        }
        const defaultDecision = snap.values.get("defaultDecision");
        if (k3if(typeof defaultDecision !== "string" || !DEFAULT_SET.has(defaultDecision))) {
            out.push(diag(FUNGI_APPK_RLW_002, "Default decision is outside the closed vocabulary.", "defaultDecision"));
            return refusedPolicy(out);
        }
        const admittedKeyKinds = readKeyKindList(snap.values.get("admittedKeyKinds"), "admittedKeyKinds", out);
        if (k3if(admittedKeyKinds === undefined))
            return refusedPolicy(out);
        const admittedSet = new Set(admittedKeyKinds);
        const ruleItems = snapshotArray(snap.values.get("rules"), MAX_RULES);
        if (k3if(ruleItems === undefined)) {
            out.push(diag(FUNGI_APPK_RLW_004, "Rules must be a dense array within bounds.", "rules"));
            return refusedPolicy(out);
        }
        if (k3if(rateLimitPolicy.ruleCountVerdictK3(ruleItems.length) !== 1)) {
            out.push(diag(FUNGI_APPK_RLW_003, "Rate-limit workload policy requires at least one rule.", "rules"));
            return refusedPolicy(out);
        }
        const rules = [];
        const seenIds = new Set();
        for (const item of ruleItems) {
            const rule = readRule(item, admittedSet, out);
            if (k3if(rule === undefined))
                return refusedPolicy(out);
            if (k3if(seenIds.has(rule.id))) {
                out.push(diag(FUNGI_APPK_RLW_003, "Rule ids must be unique.", "id"));
                return refusedPolicy(out);
            }
            seenIds.add(rule.id);
            rules.push(rule);
        }
        const ids = rules.map((r) => r.id);
        if (k3if(!strictlyAscending(ids))) {
            out.push(diag(FUNGI_APPK_RLW_003, "Rules must be ordered by strictly ascending id.", "rules"));
            return refusedPolicy(out);
        }
        const workload = readWorkload(snap.values.get("workload"), out);
        if (k3if(workload === undefined))
            return refusedPolicy(out);
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), "diagnostics", out);
            if (k3if(nested === undefined))
                return refusedPolicy(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_RLW_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedPolicy(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: RATE_LIMIT_WORKLOAD_POLICY_SCHEMA,
            name,
            defaultDecision: defaultDecision,
            admittedKeyKinds,
            rules: Object.freeze(rules),
            workload,
            diagnostics,
        });
    }
    catch {
        return refusedPolicy([diag(FUNGI_APPK_RLW_001, "Rate-limit workload policy read failed closed.", "record")]);
    }
}
export function readRateLimitWorkloadPolicy(value) {
    const created = createRateLimitWorkloadPolicy(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isRateLimitDefaultDecision(value) {
    return typeof value === "string" && DEFAULT_SET.has(value);
}
export function isRateLimitKeyKind(value) {
    return typeof value === "string" && KEY_KIND_SET.has(value);
}
