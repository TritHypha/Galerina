import { k3if, requestValidationPolicy, evalSliceK3 } from "./_k3.mjs";
import { types as nodeUtilTypes } from "node:util";
import { QUEUE_JOB_CONTRACT_SCHEMA } from "./queue-job-contract.mjs";
import { RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA } from "./runtime-audit-report-format.mjs";
import { STRUCTURED_AWAIT_POLICY_SCHEMA } from "./structured-await-policy.mjs";
const isProxy = (value) => nodeUtilTypes.isProxy(value);
export const FUNGI_APPK_CRH_001 = "FUNGI-APPK-CRH-001";
export const FUNGI_APPK_CRH_002 = "FUNGI-APPK-CRH-002";
export const FUNGI_APPK_CRH_003 = "FUNGI-APPK-CRH-003";
export const FUNGI_APPK_CRH_004 = "FUNGI-APPK-CRH-004";
export const FUNGI_APPK_CRH_005 = "FUNGI-APPK-CRH-005";
export const CORE_RUNTIME_HANDOFF_SCHEMA = "galerina.app-kernel.core-runtime-handoff/v1";
export const CORE_RUNTIME_SEAM_VERSION = "galerina.runtime.seam.v1";
export const CORE_RUNTIME_EXECUTOR_BINDINGS = Object.freeze(["deny_all"]);
export const CORE_RUNTIME_ALLOWED_EFFECTS = Object.freeze(["clock", "random"]);
export const CORE_RUNTIME_HANDOFF_FIELDS = Object.freeze([
    "schema",
    "name",
    "seamVersion",
    "executorBinding",
    "effectPolicy",
    "structuredAwait",
    "queueJob",
    "audit",
    "diagnostics",
]);
export const CORE_RUNTIME_EFFECT_POLICY_FIELDS = Object.freeze([
    "allowedEffects",
    "denyProcessEffects",
    "requireExplicitNetworkPermission",
]);
export const CORE_RUNTIME_OMITTED_SEAM_FIELDS = Object.freeze([
    "artifactSha256",
    "attestation",
    "exportName",
    "args",
    "mode",
    "projectRoot",
    "environment",
    "entryFile",
    "timeoutMs",
]);
const TYPE_NAME = { test: (v) => evalSliceK3(requestValidationPolicy, "isTypeNameK3", v, 64) === 1 };
const MAX_TOKEN = 128;
const EXECUTOR_SET = new Set(CORE_RUNTIME_EXECUTOR_BINDINGS);
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
function snapshotRecord(value, maxKeys) {
    try {
        if (k3if(value === null || typeof value !== "object" || Array.isArray(value) || isProxy(value)))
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
        if (k3if(!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype))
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
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_CRH_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_CRH_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function snapshotDiagnostics(value, out) {
    const items = snapshotArray(value, 4096);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_CRH_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
        return undefined;
    }
    const result = [];
    const known = ["code", "severity", "message", "field"];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_CRH_001, "Diagnostic entry must be a plain data object.", "diagnostics"));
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
            out.push(diag(FUNGI_APPK_CRH_002, "Diagnostic entry is outside the closed domain.", "diagnostics"));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function readEffectPolicy(value, out) {
    const snap = snapshotRecord(value, CORE_RUNTIME_EFFECT_POLICY_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_CRH_004, "Effect policy must be a plain data object.", "effectPolicy"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, CORE_RUNTIME_EFFECT_POLICY_FIELDS, CORE_RUNTIME_EFFECT_POLICY_FIELDS, "effectPolicy", out))) {
        return undefined;
    }
    const effects = snapshotArray(snap.values.get("allowedEffects"), CORE_RUNTIME_ALLOWED_EFFECTS.length);
    if (k3if(effects === undefined)) {
        out.push(diag(FUNGI_APPK_CRH_004, "allowedEffects must be a dense array within the closed bound.", "allowedEffects"));
        return undefined;
    }
    if (k3if(effects.length !== CORE_RUNTIME_ALLOWED_EFFECTS.length)) {
        out.push(diag(FUNGI_APPK_CRH_003, "allowedEffects must be the closed default pair.", "allowedEffects"));
        return undefined;
    }
    for (let i = 0; i < effects.length; i += 1) {
        if (k3if(effects[i] !== CORE_RUNTIME_ALLOWED_EFFECTS[i])) {
            out.push(diag(FUNGI_APPK_CRH_002, "allowedEffects is outside the closed vocabulary.", "allowedEffects"));
            return undefined;
        }
    }
    if (k3if(snap.values.get("denyProcessEffects") !== true)) {
        out.push(diag(FUNGI_APPK_CRH_002, "denyProcessEffects admits true only.", "denyProcessEffects"));
        return undefined;
    }
    if (k3if(snap.values.get("requireExplicitNetworkPermission") !== true)) {
        out.push(diag(FUNGI_APPK_CRH_002, "requireExplicitNetworkPermission admits true only.", "requireExplicitNetworkPermission"));
        return undefined;
    }
    return Object.freeze({
        allowedEffects: CORE_RUNTIME_ALLOWED_EFFECTS,
        denyProcessEffects: true,
        requireExplicitNetworkPermission: true,
    });
}
function refusedHandoff(diagnostics) {
    return Object.freeze({
        schema: CORE_RUNTIME_HANDOFF_SCHEMA,
        name: "",
        seamVersion: CORE_RUNTIME_SEAM_VERSION,
        executorBinding: "deny_all",
        effectPolicy: Object.freeze({
            allowedEffects: CORE_RUNTIME_ALLOWED_EFFECTS,
            denyProcessEffects: true,
            requireExplicitNetworkPermission: true,
        }),
        structuredAwait: STRUCTURED_AWAIT_POLICY_SCHEMA,
        queueJob: QUEUE_JOB_CONTRACT_SCHEMA,
        audit: RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA,
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createCoreRuntimeHandoff(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, CORE_RUNTIME_HANDOFF_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_CRH_001, "Core-runtime handoff must be a plain data object.", "record"));
            return refusedHandoff(out);
        }
        if (k3if(!requireKeysSubset(snap, CORE_RUNTIME_HANDOFF_FIELDS, CORE_RUNTIME_HANDOFF_FIELDS.filter((k) => k !== "diagnostics"), "record", out))) {
            return refusedHandoff(out);
        }
        if (k3if(snap.values.get("schema") !== CORE_RUNTIME_HANDOFF_SCHEMA)) {
            out.push(diag(FUNGI_APPK_CRH_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedHandoff(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !TYPE_NAME.test(name))) {
            out.push(diag(FUNGI_APPK_CRH_002, "Handoff name is outside the closed domain.", "name"));
            return refusedHandoff(out);
        }
        if (k3if(snap.values.get("seamVersion") !== CORE_RUNTIME_SEAM_VERSION)) {
            out.push(diag(FUNGI_APPK_CRH_002, "Seam version is outside the closed vocabulary.", "seamVersion"));
            return refusedHandoff(out);
        }
        const binding = snap.values.get("executorBinding");
        if (k3if(typeof binding !== "string" || !EXECUTOR_SET.has(binding))) {
            out.push(diag(FUNGI_APPK_CRH_002, "Executor binding is outside the closed vocabulary.", "executorBinding"));
            return refusedHandoff(out);
        }
        const effectPolicy = readEffectPolicy(snap.values.get("effectPolicy"), out);
        if (k3if(effectPolicy === undefined))
            return refusedHandoff(out);
        if (k3if(snap.values.get("structuredAwait") !== STRUCTURED_AWAIT_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_CRH_002, "structuredAwait must reference the shipped Structured Await schema.", "structuredAwait"));
            return refusedHandoff(out);
        }
        if (k3if(snap.values.get("queueJob") !== QUEUE_JOB_CONTRACT_SCHEMA)) {
            out.push(diag(FUNGI_APPK_CRH_002, "queueJob must reference the shipped queue/job schema.", "queueJob"));
            return refusedHandoff(out);
        }
        if (k3if(snap.values.get("audit") !== RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA)) {
            out.push(diag(FUNGI_APPK_CRH_002, "audit must reference the shipped runtime-audit schema.", "audit"));
            return refusedHandoff(out);
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), out);
            if (k3if(nested === undefined))
                return refusedHandoff(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_CRH_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedHandoff(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: CORE_RUNTIME_HANDOFF_SCHEMA,
            name,
            seamVersion: CORE_RUNTIME_SEAM_VERSION,
            executorBinding: "deny_all",
            effectPolicy,
            structuredAwait: STRUCTURED_AWAIT_POLICY_SCHEMA,
            queueJob: QUEUE_JOB_CONTRACT_SCHEMA,
            audit: RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA,
            diagnostics,
        });
    }
    catch {
        return refusedHandoff([diag(FUNGI_APPK_CRH_001, "Core-runtime handoff read failed closed.", "record")]);
    }
}
export function readCoreRuntimeHandoff(value) {
    const created = createCoreRuntimeHandoff(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function checkCoreRuntimeHandoff(value) {
    const created = createCoreRuntimeHandoff(value);
    if (k3if(created.diagnostics.length === 0)) {
        return Object.freeze({ ok: true, schema: CORE_RUNTIME_HANDOFF_SCHEMA });
    }
    return Object.freeze({
        ok: false,
        schema: CORE_RUNTIME_HANDOFF_SCHEMA,
        diagnostics: created.diagnostics,
    });
}
