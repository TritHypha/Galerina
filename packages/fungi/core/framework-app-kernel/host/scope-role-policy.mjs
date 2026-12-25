import { k3if, scopeRolePolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_SRP_001 = "FUNGI-APPK-SRP-001";
export const FUNGI_APPK_SRP_002 = "FUNGI-APPK-SRP-002";
export const FUNGI_APPK_SRP_003 = "FUNGI-APPK-SRP-003";
export const FUNGI_APPK_SRP_004 = "FUNGI-APPK-SRP-004";
export const FUNGI_APPK_SRP_005 = "FUNGI-APPK-SRP-005";
export const SCOPE_ROLE_POLICY_SCHEMA = "galerina.app-kernel.scope-role-policy/v1";
export const SCOPE_ROLE_DEFAULT_DECISIONS = Object.freeze(["deny"]);
export const SCOPE_ROLE_POLICY_FIELDS = Object.freeze([
    "schema",
    "name",
    "defaultDecision",
    "admittedScopes",
    "roles",
    "diagnostics",
]);
export const ROLE_DESCRIPTOR_FIELDS = Object.freeze(["id", "scopes"]);
const isTypeName = (v) => evalSliceK3(scopeRolePolicy, "isTypeNameK3", v, 64) === 1;
const isRoleId = (v) => evalSliceK3(scopeRolePolicy, "isRoleIdK3", v, 64) === 1;
const isScopeToken = (v) => evalSliceK3(scopeRolePolicy, "isScopeTokenK3", v, 64) === 1;
const MAX_ROLES = 64;
const MAX_SCOPES = 256;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const DEFAULT_SET = new Set(SCOPE_ROLE_DEFAULT_DECISIONS);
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
            out.push(diag(FUNGI_APPK_SRP_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_SRP_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function isWildcardScope(token) {
    return token.includes("*") || token.includes("?") || token === "any" || token === "all";
}
function readScopeList(value, field, max, out, requireNonEmpty) {
    const items = snapshotArray(value, max);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_SRP_004, "Scope list must be a dense array within bounds.", field));
        return undefined;
    }
    const countVerdict = scopeRolePolicy.scopeCountVerdictK3(items.length, requireNonEmpty ? 1 : 0);
    if (k3if(countVerdict === -2)) {
        out.push(diag(FUNGI_APPK_SRP_003, "Scope list must be non-empty.", field));
        return undefined;
    }
    if (k3if(countVerdict !== 1)) {
        out.push(diag(FUNGI_APPK_SRP_004, "Scope list must be a dense array within bounds.", field));
        return undefined;
    }
    const scopes = [];
    for (const item of items) {
        if (k3if(!isScopeToken(item))) {
            out.push(diag(FUNGI_APPK_SRP_002, "Scope token is outside the closed domain.", field));
            return undefined;
        }
        scopes.push(item);
    }
    if (k3if(!strictlyAscending(scopes))) {
        out.push(diag(FUNGI_APPK_SRP_002, "Scope list must be strictly ascending with no duplicates.", field));
        return undefined;
    }
    return Object.freeze(scopes);
}
function snapshotDiagnostics(value, field, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_SRP_001, "Diagnostics must be a dense array within bounds.", field));
        return undefined;
    }
    const result = [];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_SRP_001, "Diagnostic entry must be a plain data object.", field));
            return undefined;
        }
        const known = new Set(["code", "severity", "message", "field"]);
        if (k3if([...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_SRP_001, "Diagnostic entry has a key outside the closed shape.", field));
            return undefined;
        }
        for (const req of known) {
            if (k3if(!snap.values.has(req))) {
                out.push(diag(FUNGI_APPK_SRP_001, "Diagnostic entry is missing a required field.", field));
                return undefined;
            }
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_SRP_002, "Diagnostic code is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(severity !== "error")) {
            out.push(diag(FUNGI_APPK_SRP_002, "Diagnostic severity is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof message !== "string" || message.length === 0 || message.length > 512)) {
            out.push(diag(FUNGI_APPK_SRP_002, "Diagnostic message is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_SRP_002, "Diagnostic field is outside the closed domain.", field));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function readRole(value, admitted, out) {
    const snap = snapshotRecord(value, ROLE_DESCRIPTOR_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_SRP_004, "Role descriptor must be a plain data object.", "roles"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, ROLE_DESCRIPTOR_FIELDS, ["id", "scopes"], "roles", out))) {
        return undefined;
    }
    const id = snap.values.get("id");
    if (k3if(!isRoleId(id))) {
        out.push(diag(FUNGI_APPK_SRP_002, "Role id is outside the closed domain.", "id"));
        return undefined;
    }
    const scopes = readScopeList(snap.values.get("scopes"), "scopes", MAX_SCOPES, out, true);
    if (k3if(scopes === undefined))
        return undefined;
    for (const scope of scopes) {
        if (k3if(!admitted.has(scope))) {
            out.push(diag(FUNGI_APPK_SRP_003, "Role scopes must be a subset of admittedScopes.", "scopes"));
            return undefined;
        }
    }
    return Object.freeze({ id, scopes });
}
function refusedPolicy(diagnostics) {
    return Object.freeze({
        schema: SCOPE_ROLE_POLICY_SCHEMA,
        name: "Refused",
        defaultDecision: "deny",
        admittedScopes: Object.freeze([]),
        roles: Object.freeze([]),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createScopeRolePolicy(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, SCOPE_ROLE_POLICY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_SRP_001, "Scope role policy must be a plain data object.", "record"));
            return refusedPolicy(out);
        }
        if (k3if(!requireKeysSubset(snap, SCOPE_ROLE_POLICY_FIELDS, ["schema", "name", "defaultDecision", "admittedScopes", "roles"], "record", out))) {
            return refusedPolicy(out);
        }
        const schema = snap.values.get("schema");
        if (k3if(schema !== SCOPE_ROLE_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_SRP_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedPolicy(out);
        }
        const name = snap.values.get("name");
        if (k3if(!isTypeName(name))) {
            out.push(diag(FUNGI_APPK_SRP_002, "Policy name is outside the closed domain.", "name"));
            return refusedPolicy(out);
        }
        const defaultDecision = snap.values.get("defaultDecision");
        if (k3if(typeof defaultDecision !== "string" || !DEFAULT_SET.has(defaultDecision))) {
            out.push(diag(FUNGI_APPK_SRP_002, "Default decision is outside the closed vocabulary.", "defaultDecision"));
            return refusedPolicy(out);
        }
        const admittedScopes = readScopeList(snap.values.get("admittedScopes"), "admittedScopes", MAX_SCOPES, out, true);
        if (k3if(admittedScopes === undefined))
            return refusedPolicy(out);
        const admittedSet = new Set(admittedScopes);
        const roleItems = snapshotArray(snap.values.get("roles"), MAX_ROLES);
        if (k3if(roleItems === undefined)) {
            out.push(diag(FUNGI_APPK_SRP_004, "Roles must be a dense array within bounds.", "roles"));
            return refusedPolicy(out);
        }
        if (k3if(roleItems.length === 0)) {
            out.push(diag(FUNGI_APPK_SRP_003, "Scope role policy requires at least one role.", "roles"));
            return refusedPolicy(out);
        }
        const roles = [];
        const seenIds = new Set();
        for (const item of roleItems) {
            const role = readRole(item, admittedSet, out);
            if (k3if(role === undefined))
                return refusedPolicy(out);
            if (k3if(seenIds.has(role.id))) {
                out.push(diag(FUNGI_APPK_SRP_003, "Role ids must be unique.", "id"));
                return refusedPolicy(out);
            }
            seenIds.add(role.id);
            roles.push(role);
        }
        const ids = roles.map((r) => r.id);
        if (k3if(!strictlyAscending(ids))) {
            out.push(diag(FUNGI_APPK_SRP_003, "Roles must be ordered by strictly ascending id.", "roles"));
            return refusedPolicy(out);
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), "diagnostics", out);
            if (k3if(nested === undefined))
                return refusedPolicy(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_SRP_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedPolicy(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: SCOPE_ROLE_POLICY_SCHEMA,
            name,
            defaultDecision: defaultDecision,
            admittedScopes,
            roles: Object.freeze(roles),
            diagnostics,
        });
    }
    catch {
        return refusedPolicy([diag(FUNGI_APPK_SRP_001, "Scope role policy read failed closed.", "record")]);
    }
}
export function readScopeRolePolicy(value) {
    const created = createScopeRolePolicy(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isScopeRoleDefaultDecision(value) {
    return typeof value === "string" && DEFAULT_SET.has(value);
}
