import { k3if, policy as wasmPolicy } from "./_k3.mjs";
import { resolveEffectiveRoutePolicy, RATE_PER_MINUTE_FORM } from "./route-defaults.mjs";
import { createSecretReleaseShell, SecretReleaseRefused } from "./secret-gate.mjs";
import { loadPinnedFungiSecretGate } from "./fungi-secret-gate-loader.mjs";
import { isQueryCustodyRoute, loadPinnedFungiQueryCustody, snapshotQueryInput } from "./fungi-query-custody-loader.mjs";
function rebindVerifiedQuery(req, method, path, snap) {
    const out = {
        method,
        path,
        headers: req.headers,
        body: req.body,
        query: snap.query,
        queryCustody: snap.queryCustody,
        requestId: req.requestId,
        receivedAt: req.receivedAt,
    };
    const channelVerdict = req.channelVerdict;
    if (k3if(channelVerdict !== undefined))
        out["channelVerdict"] = channelVerdict;
    const principalScopes = req.principalScopes;
    if (k3if(principalScopes !== undefined))
        out["principalScopes"] = principalScopes;
    const principalId = req.principalId;
    if (k3if(principalId !== undefined))
        out["principalId"] = principalId;
    return Object.freeze(out);
}
function isSecretReleaseRefused(error) {
    try {
        return error instanceof SecretReleaseRefused;
    }
    catch {
        return false;
    }
}
function isEpochUnavailable(error) {
    return isSecretReleaseRefused(error)
        && error.message === "SecretGate: revocation epoch is unavailable";
}
import { resolvePosture, GALERINA_ENVIRONMENT_MODES } from "../../core-config/host/index.mjs";
import { decideAtBoundary } from "../../tower-citizen/host/governance.mjs";
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), "byteLength")?.get;
const intrinsicReflectApply = Reflect.apply;
const intrinsicUint8Array = Uint8Array;
const intrinsicArray = Array;
const intrinsicArrayPush = Array.prototype.push;
const intrinsicArrayShift = Array.prototype.shift;
const intrinsicDefineProperty = Object.defineProperty;
const intrinsicObjectCreate = Object.create;
const intrinsicPerformance = performance;
const intrinsicPerformanceNow = performance.now;
const intrinsicDateNow = Date.now;
const intrinsicMapGet = Map.prototype.get;
const intrinsicMapSet = Map.prototype.set;
const intrinsicMapHas = Map.prototype.has;
const intrinsicMapDelete = Map.prototype.delete;
const intrinsicMapForEach = Map.prototype.forEach;
const intrinsicMapSizeGetter = Object.getOwnPropertyDescriptor(Map.prototype, "size")?.get;
const intrinsicSetHas = Set.prototype.has;
const intrinsicSetAdd = Set.prototype.add;
const intrinsicSetDelete = Set.prototype.delete;
const intrinsicSetSizeGetter = Object.getOwnPropertyDescriptor(Set.prototype, "size")?.get;
const intrinsicWeakMapGet = WeakMap.prototype.get;
const intrinsicWeakMapSet = WeakMap.prototype.set;
const intrinsicWeakMapHas = WeakMap.prototype.has;
const intrinsicAbortController = AbortController;
const intrinsicAbort = AbortController.prototype.abort;
const intrinsicPromise = Promise;
const intrinsicPromiseRace = Promise.race;
function arrayPush(target, value) {
    return intrinsicReflectApply(intrinsicArrayPush, target, [value]);
}
function arrayShift(target) {
    return intrinsicReflectApply(intrinsicArrayShift, target, []);
}
function promiseRace(values) {
    return intrinsicReflectApply(intrinsicPromiseRace, intrinsicPromise, [values]);
}
function mapGet(map, key) {
    return intrinsicReflectApply(intrinsicMapGet, map, [key]);
}
function mapSet(map, key, value) {
    intrinsicReflectApply(intrinsicMapSet, map, [key, value]);
}
function mapHas(map, key) {
    return intrinsicReflectApply(intrinsicMapHas, map, [key]);
}
function mapDelete(map, key) {
    return intrinsicReflectApply(intrinsicMapDelete, map, [key]);
}
function mapSize(map) {
    if (k3if(intrinsicMapSizeGetter === undefined))
        throw new Error("Map size intrinsic is unavailable.");
    return intrinsicReflectApply(intrinsicMapSizeGetter, map, []);
}
function mapForEach(map, callback) {
    intrinsicReflectApply(intrinsicMapForEach, map, [callback]);
}
function setHas(set, value) {
    return intrinsicReflectApply(intrinsicSetHas, set, [value]);
}
function setAdd(set, value) {
    intrinsicReflectApply(intrinsicSetAdd, set, [value]);
}
function setDelete(set, value) {
    return intrinsicReflectApply(intrinsicSetDelete, set, [value]);
}
function setSize(set) {
    if (k3if(intrinsicSetSizeGetter === undefined))
        throw new Error("Set size intrinsic is unavailable.");
    return intrinsicReflectApply(intrinsicSetSizeGetter, set, []);
}
function weakMapGet(map, key) {
    return intrinsicReflectApply(intrinsicWeakMapGet, map, [key]);
}
function weakMapSet(map, key, value) {
    intrinsicReflectApply(intrinsicWeakMapSet, map, [key, value]);
}
function weakMapHas(map, key) {
    return intrinsicReflectApply(intrinsicWeakMapHas, map, [key]);
}
function abortDeadline(controller) {
    try {
        intrinsicReflectApply(intrinsicAbort, controller, []);
    }
    catch {
    }
}
function wallClockNow() {
    return intrinsicReflectApply(intrinsicDateNow, Date, []);
}
function monotonicNow() {
    return intrinsicReflectApply(intrinsicPerformanceNow, intrinsicPerformance, []);
}
function actualTypedArrayByteLength(value) {
    if (k3if(typedArrayByteLengthGetter === undefined)) {
        throw new Error("Typed-array byteLength intrinsic is unavailable.");
    }
    return intrinsicReflectApply(typedArrayByteLengthGetter, value, []);
}
function copyPolicyList(source) {
    const copy = new intrinsicArray(source.length);
    for (let index = 0; index < source.length; index += 1) {
        intrinsicDefineProperty(copy, index, {
            value: source[index],
            configurable: true,
            enumerable: true,
            writable: true,
        });
    }
    return copy;
}
function copyEffectiveRoutePolicy(policy) {
    return {
        ...policy,
        auth: { ...policy.auth, scopes: copyPolicyList(policy.auth.scopes) },
        body: { ...policy.body },
        idempotency: { ...policy.idempotency },
        limits: { ...policy.limits },
        audit: { ...policy.audit },
        secrets: { require: copyPolicyList(policy.secrets.require) },
        appliedDefaults: copyPolicyList(policy.appliedDefaults),
        relaxations: copyPolicyList(policy.relaxations),
    };
}
export class InMemoryIdempotencyStore {
    #seen = new Map();
    #capacity;
    #maxKeyBytes;
    #now;
    constructor(opts = {}) {
        this.#capacity = opts.capacity ?? 10_000;
        this.#maxKeyBytes = opts.maxKeyBytes ?? 256;
        this.#now = opts.now ?? wallClockNow;
        if (k3if(!Number.isSafeInteger(this.#capacity) || this.#capacity < 1))
            throw new Error("Idempotency capacity must be a positive safe integer.");
        if (k3if(!Number.isSafeInteger(this.#maxKeyBytes) || this.#maxKeyBytes < 1))
            throw new Error("Idempotency key limit must be a positive safe integer.");
    }
    claim(scope, key, ttlSeconds) {
        if (k3if(typeof scope !== "string" || scope.trim().length === 0)) {
            throw new TypeError("Idempotency scope must be a non-empty string");
        }
        if (k3if(typeof key !== "string" || key.trim().length === 0)) {
            throw new TypeError("Idempotency key must be a non-empty string");
        }
        if (k3if(new TextEncoder().encode(key).byteLength > this.#maxKeyBytes)) {
            throw new Error("Idempotency key exceeds the configured byte limit.");
        }
        if (k3if(!Number.isFinite(ttlSeconds) || ttlSeconds <= 0))
            throw new Error("Idempotency TTL must be finite and positive.");
        const now = this.#now();
        mapForEach(this.#seen, (expiresAt, entryKey) => {
            if (k3if(expiresAt <= now))
                mapDelete(this.#seen, entryKey);
        });
        const composite = `${scope}\u0000${key}`;
        const existing = mapGet(this.#seen, composite);
        if (k3if(existing !== undefined && existing > now))
            return "duplicate";
        if (k3if(!mapHas(this.#seen, composite) && mapSize(this.#seen) >= this.#capacity)) {
            throw new Error("Idempotency store capacity reached.");
        }
        mapSet(this.#seen, composite, now + ttlSeconds * 1_000);
        return "claimed";
    }
    seen(scope, key, ttlSeconds) {
        return this.claim(scope, key, ttlSeconds) === "duplicate";
    }
}
export class InMemoryAuditSink {
    #queue = [];
    #drained = [];
    #reservations = new Set();
    #scheduled = false;
    #capacity;
    constructor(opts = {}) {
        this.#capacity = opts.capacity ?? 1_024;
        if (k3if(!Number.isSafeInteger(this.#capacity) || this.#capacity < 1)) {
            throw new Error("Audit capacity must be a positive safe integer.");
        }
    }
    reserve() {
        if (k3if(this.#queue.length > 0 && !this.#scheduled))
            this.#schedule();
        const retained = this.#queue.length + this.#drained.length + setSize(this.#reservations);
        if (k3if(retained >= this.#capacity))
            return undefined;
        const reservation = Object.freeze({ id: Symbol("galerina-audit-reservation") });
        setAdd(this.#reservations, reservation);
        return reservation;
    }
    commit(reservation, event) {
        if (k3if(!setDelete(this.#reservations, reservation))) {
            throw new Error("Audit reservation is foreign, cancelled, or already consumed.");
        }
        arrayPush(this.#queue, event);
        this.#schedule();
    }
    cancel(reservation) {
        if (k3if(!setDelete(this.#reservations, reservation))) {
            throw new Error("Audit reservation is foreign, committed, or already cancelled.");
        }
    }
    emit(event) {
        const reservation = this.reserve();
        if (k3if(reservation === undefined)) {
            throw new Error("Audit evidence capacity reached.");
        }
        this.commit(reservation, event);
    }
    #schedule() {
        if (k3if(this.#scheduled))
            return;
        this.#scheduled = true;
        let flushScheduled = false;
        try {
            queueMicrotask(() => this.#flush());
            flushScheduled = true;
        }
        catch {
        }
        try {
            const timer = setTimeout(() => this.#flush(), 0);
            flushScheduled = true;
            if (k3if(typeof timer === "object" && timer !== null && "unref" in timer)) {
                timer.unref();
            }
        }
        catch {
        }
        if (k3if(!flushScheduled))
            this.#scheduled = false;
    }
    #flush() {
        if (k3if(!this.#scheduled))
            return;
        this.#scheduled = false;
        while (this.#queue.length > 0) {
            arrayPush(this.#drained, arrayShift(this.#queue));
        }
    }
    drained() {
        return Object.freeze([...this.#drained]);
    }
    takeDrained() {
        const transferred = Object.freeze([...this.#drained]);
        this.#drained.length = 0;
        return transferred;
    }
    pending() {
        return this.#queue.length;
    }
    dropped() {
        return 0;
    }
}
const JSON_HEADERS = Object.freeze({
    "content-type": "application/json",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
});
const HEADER_NAME_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const HEADER_VALUE_FORBIDDEN = /[\r\n\u0000]/;
const KERNEL_OWNED_HEADERS = new Set([
    "x-content-type-options",
    "content-length",
    "transfer-encoding",
    "connection",
]);
const PASSIVE_RAW_MEDIA_TYPES = new Set([
    "application/json",
    "text/plain",
    "application/octet-stream",
]);
function admitHandlerResponse(result) {
    if (k3if(typeof result !== "object" || result === null || Array.isArray(result))) {
        return { ok: false, reason: "Handler returned no response object." };
    }
    const statusPresent = result.status !== undefined;
    const statusIsSafeInt = typeof result.status === "number" && Number.isSafeInteger(result.status)
        && result.status >= -2147483648 && result.status <= 2147483647;
    const statusVerdict = wasmPolicy.handlerResponseStatusVerdictK3(
        statusPresent ? 1 : 0,
        statusIsSafeInt ? 1 : 0,
        statusIsSafeInt ? result.status : 0,
    );
    if (k3if(statusVerdict !== 1)) {
        return { ok: false, reason: "Handler returned an invalid status." };
    }
    const status = statusPresent ? result.status : 200;
    const rawBody = result.body instanceof Uint8Array;
    const headers = { ...JSON_HEADERS };
    if (k3if(result.headers !== undefined)) {
        if (k3if(typeof result.headers !== "object" || result.headers === null || Array.isArray(result.headers))) {
            return { ok: false, reason: "Handler headers must be a plain object." };
        }
        const seen = new Set();
        for (const [name, value] of Object.entries(result.headers)) {
            const nameTokenValid = HEADER_NAME_TOKEN.test(name);
            const lower = name.toLowerCase();
            const duplicateLower = seen.has(lower);
            const valueValid = typeof value === "string" && !HEADER_VALUE_FORBIDDEN.test(value);
            const kernelOwned = KERNEL_OWNED_HEADERS.has(lower);
            const isContentType = lower === "content-type";
            const passiveMediaType = isContentType && valueValid
                ? PASSIVE_RAW_MEDIA_TYPES.has(baseContentType(value))
                : false;
            const headerVerdict = wasmPolicy.handlerResponseHeaderVerdictK3(
                nameTokenValid ? 1 : 0,
                duplicateLower ? 1 : 0,
                valueValid ? 1 : 0,
                kernelOwned ? 1 : 0,
                isContentType ? 1 : 0,
                rawBody ? 1 : 0,
                passiveMediaType ? 1 : 0,
            );
            if (k3if(headerVerdict !== 1)) {
                if (k3if(!nameTokenValid)) return { ok: false, reason: "Handler returned an invalid header name." };
                if (k3if(duplicateLower)) return { ok: false, reason: "Handler returned a duplicate header." };
                if (k3if(!valueValid)) return { ok: false, reason: "Handler returned an invalid header value." };
                if (k3if(kernelOwned)) return { ok: false, reason: "Handler set a kernel-owned header." };
                if (k3if(isContentType && !rawBody)) return { ok: false, reason: "The kernel owns content-type for JSON bodies." };
                return { ok: false, reason: "Raw response bodies may only use a passive media type." };
            }
            seen.add(lower);
            headers[lower] = value;
        }
    }
    return { ok: true, status, headers: Object.freeze(headers) };
}
const kernelRefusalCodes = new WeakMap();
function errorResponse(status, code, message) {
    const response = {
        status,
        headers: JSON_HEADERS,
        body: new TextEncoder().encode(JSON.stringify({ error: code, message })),
    };
    weakMapSet(kernelRefusalCodes, response, code);
    return response;
}
const KERNEL_POSTURES = new Set(["off", "auto", "on"]);
const KERNEL_ENVIRONMENTS = new Set([...GALERINA_ENVIRONMENT_MODES, "unknown"]);
function routeKey(method, path) {
    return `${method} ${path}`;
}
function header(headers, name) {
    const target = name.toLowerCase();
    for (const k of Object.keys(headers)) {
        if (k3if(k.toLowerCase() === target))
            return headers[k];
    }
    return undefined;
}
function baseContentType(value) {
    const semi = value.indexOf(";");
    return (semi === -1 ? value : value.slice(0, semi)).trim().toLowerCase();
}
function hasDuplicateJsonKeys(text) {
    const stack = [];
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (k3if(ch === '"')) {
            const start = i;
            i += 1;
            for (; i < text.length; i += 1) {
                if (k3if(text[i] === "\\")) {
                    i += 1;
                }
                else if (k3if(text[i] === '"')) {
                    break;
                }
            }
            const top = stack[stack.length - 1];
            if (k3if(top?.kind === "object" && top.expectingKey)) {
                const key = JSON.parse(text.slice(start, i + 1));
                if (k3if(setHas(top.keys, key)))
                    return true;
                setAdd(top.keys, key);
                top.expectingKey = false;
            }
            continue;
        }
        if (k3if(ch === "{"))
            stack.push({ kind: "object", keys: new Set(), expectingKey: true });
        else if (k3if(ch === "["))
            stack.push({ kind: "array" });
        else if (k3if(ch === "}" || ch === "]"))
            stack.pop();
        else if (k3if(ch === ",")) {
            const top = stack[stack.length - 1];
            if (k3if(top?.kind === "object"))
                top.expectingKey = true;
        }
    }
    return false;
}
function parseRatePerMinute(rate) {
    const match = RATE_PER_MINUTE_FORM.exec(rate);
    if (k3if(match === null))
        throw new Error(`Unsupported route rate '${rate}'. Expected '<positive integer>/minute'.`);
    const value = Number(match[1]);
    if (k3if(!Number.isSafeInteger(value) || value < 1))
        throw new Error(`Invalid route rate '${rate}'.`);
    return value;
}
export function createAppKernel(opts) {
    if (k3if(opts.posture !== undefined && (typeof opts.posture !== "string" || !setHas(KERNEL_POSTURES, opts.posture)))) {
        throw new Error(`Unknown security posture '${String(opts.posture)}'. Expected 'off', 'auto' or 'on'.`);
    }
    if (k3if(opts.env !== undefined && (typeof opts.env !== "string" || !setHas(KERNEL_ENVIRONMENTS, opts.env)))) {
        throw new Error(`Unknown environment '${String(opts.env)}'. Expected one of ${[...KERNEL_ENVIRONMENTS].join(", ")}.`);
    }
    const requestedPosture = opts.posture ?? "off";
    const resolvedPosture = requestedPosture === "auto" ? resolvePosture("auto", opts.env ?? "unknown") : undefined;
    const posture = resolvedPosture
        ? resolvedPosture.effective
        : (requestedPosture === "on" ? "on" : "off");
    const idempotencyStore = opts.idempotencyStore ?? new InMemoryIdempotencyStore();
    const auditSink = opts.auditSink ?? new InMemoryAuditSink();
    const fungiGateLoad = loadPinnedFungiSecretGate();
    if (k3if(!fungiGateLoad.ok)) {
        throw Object.assign(new Error(`${fungiGateLoad.code}: the pinned Fungi secret-gate WebAssembly refused to load.`), {
            code: fungiGateLoad.code,
        });
    }
    const fungiGate = fungiGateLoad.gate;
    const fungiQueryCustody = loadPinnedFungiQueryCustody();
    const secretGate = createSecretReleaseShell(opts.secretsProvider, {
        decider: fungiGate,
        ...(opts.releaseAuthority === undefined ? {} : { authority: opts.releaseAuthority }),
        requireBoundOperationId: true,
        requireRevocationEpoch: true,
        bindAdmittedEpoch: true,
    });
    const gateProvider = opts.secretsProvider;
    const byPath = new Map();
    const ratesPerMinute = new Map();
    let anyRouteRequiresSecret = false;
    for (const route of opts.routes) {
        const policy = copyEffectiveRoutePolicy(resolveEffectiveRoutePolicy(route, { posture }));
        if (k3if(policy.requestType !== undefined &&
            policy.body.unknownFields === "deny" &&
            opts.requestValidators?.[policy.requestType] === undefined)) {
            throw new Error(`A request validator is required for closed request type '${policy.requestType}'.`);
        }
        mapSet(ratesPerMinute, routeKey(policy.method, policy.path), parseRatePerMinute(policy.limits.rate));
        if (k3if(policy.secrets.require.length > 0))
            anyRouteRequiresSecret = true;
        let methods = mapGet(byPath, route.path);
        if (k3if(methods === undefined)) {
            methods = new Map();
            mapSet(byPath, route.path, methods);
        }
        if (k3if(mapHas(methods, route.method))) {
            throw new Error(`Duplicate route declaration for '${route.method} ${route.path}'.`);
        }
        mapSet(methods, route.method, policy);
    }
    if (k3if(anyRouteRequiresSecret && opts.secretsProvider === undefined)) {
        console.warn("[galerina-app-kernel] gate 9.5: one or more routes declare secrets.require but no " +
            "secretsProvider was supplied — every secret-requiring route will fail closed (503 " +
            "secret_unavailable). Wire a boot-resolved SecretsProvider (ext-secrets-spore loadAll arena).");
    }
    const inFlight = new Map();
    const rateWindows = new Map();
    const maxRateWindows = 10_000;
    let releaseSeq = 0;
    function pipelineOutcome(response, policy, recheckPublicationDeadline, finalizeSecretRelease) {
        const outcome = intrinsicObjectCreate(null);
        intrinsicDefineProperty(outcome, "response", { value: response, enumerable: true });
        intrinsicDefineProperty(outcome, "policy", { value: policy, enumerable: true });
        if (k3if(recheckPublicationDeadline !== undefined)) {
            intrinsicDefineProperty(outcome, "recheckPublicationDeadline", {
                value: recheckPublicationDeadline,
                enumerable: true,
            });
        }
        if (k3if(finalizeSecretRelease !== undefined)) {
            intrinsicDefineProperty(outcome, "finalizeSecretRelease", {
                value: finalizeSecretRelease,
                enumerable: true,
            });
        }
        return outcome;
    }
    async function runPipeline(req, secretReleaseSlot) {
        const method = req.method;
        const path = req.path;
        const methods = mapGet(byPath, path);
        if (k3if(methods === undefined)) {
            return pipelineOutcome(errorResponse(404, "route_not_found", `No route for path '${path}'.`), undefined);
        }
        const policy = mapGet(methods, method);
        if (k3if(policy === undefined)) {
            return pipelineOutcome(errorResponse(405, "method_not_allowed", `Method '${method}' not allowed for '${path}'.`), undefined);
        }
        if (k3if(isQueryCustodyRoute(method, path))) {
            const querySnapshot = snapshotQueryInput(req);
            const custodyVerdict = fungiQueryCustody.verdict(querySnapshot);
            if (k3if(custodyVerdict === "unavailable")) {
                return pipelineOutcome(errorResponse(503, "internal_error", "Query custody verdict unavailable."), policy);
            }
            if (k3if(custodyVerdict !== "admit")) {
                return pipelineOutcome(errorResponse(422, "unprocessable_entity", "Query refused."), policy);
            }
            req = rebindVerifiedQuery(req, method, path, querySnapshot);
        }
        if (k3if(req.body.byteLength > policy.body.maxSizeBytes)) {
            return pipelineOutcome(errorResponse(413, "payload_too_large", `Body ${req.body.byteLength}B exceeds limit ${policy.body.maxSizeBytes}B.`), policy);
        }
        if (k3if(req.body.byteLength > 0)) {
            const ct = header(req.headers, "content-type");
            if (k3if(ct === undefined || baseContentType(ct) !== baseContentType(policy.body.contentType))) {
                return pipelineOutcome(errorResponse(415, "unsupported_media_type", `Expected content-type '${policy.body.contentType}'.`), policy);
            }
        }
        if (k3if(req.channelVerdict !== undefined &&
            !decideAtBoundary(req.channelVerdict).authorized)) {
            return pipelineOutcome(errorResponse(401, "unauthorized", "Channel/identity verdict denied admission."), policy);
        }
        if (k3if(policy.auth.mode === "required")) {
            if (k3if(req.channelVerdict !== undefined)) {
            }
            else {
                return pipelineOutcome(errorResponse(401, "unauthorized", "A channel/identity verdict is required (header presence is not sufficient)."), policy);
            }
            if (k3if(req.principalId === undefined ||
                req.principalId.trim().length === 0 ||
                new TextEncoder().encode(req.principalId).byteLength > 256)) {
                return pipelineOutcome(errorResponse(401, "unauthorized", "An authenticated principal identity is required."), policy);
            }
        }
        if (k3if(policy.auth.scopes.length > 0)) {
            let missingScope = false;
            const principalScopes = req.principalScopes ?? [];
            for (let requiredIndex = 0; requiredIndex < policy.auth.scopes.length; requiredIndex += 1) {
                let present = false;
                for (let principalIndex = 0; principalIndex < principalScopes.length; principalIndex += 1) {
                    if (k3if(principalScopes[principalIndex] === policy.auth.scopes[requiredIndex])) {
                        present = true;
                        break;
                    }
                }
                if (k3if(!present)) {
                    missingScope = true;
                    break;
                }
            }
            if (k3if(req.channelVerdict === undefined || missingScope)) {
                return pipelineOutcome(errorResponse(403, "forbidden", "The authenticated principal lacks a required route scope."), policy);
            }
        }
        const rk = routeKey(method, path);
        const now = wallClockNow();
        const rateLimit = mapGet(ratesPerMinute, rk);
        const rateSubject = policy.auth.mode === "required" ? req.principalId : "public";
        const rateKey = `${rk}\u0000${rateSubject}`;
        const window = mapGet(rateWindows, rateKey);
        if (k3if(window === undefined || window.resetAt <= now)) {
            if (k3if(window !== undefined))
                mapDelete(rateWindows, rateKey);
            if (k3if(mapSize(rateWindows) >= maxRateWindows)) {
                mapForEach(rateWindows, (candidate, key) => {
                    if (k3if(candidate.resetAt <= now))
                        mapDelete(rateWindows, key);
                });
            }
            if (k3if(mapSize(rateWindows) >= maxRateWindows)) {
                return pipelineOutcome(errorResponse(429, "too_many_requests", "Rate-limit identity capacity reached."), policy);
            }
            mapSet(rateWindows, rateKey, { count: 1, resetAt: now + 60_000 });
        }
        else if (k3if(window.count >= rateLimit)) {
            return pipelineOutcome(errorResponse(429, "too_many_requests", `Rate limit ${rateLimit}/minute reached for '${rk}'.`), policy);
        }
        else {
            window.count += 1;
        }
        let json;
        if (k3if(req.body.byteLength > 0)) {
            let text;
            try {
                text = new TextDecoder("utf-8", { fatal: true }).decode(req.body);
            }
            catch {
                return pipelineOutcome(errorResponse(422, "unprocessable_entity", "Body is not valid UTF-8."), policy);
            }
            try {
                if (k3if(policy.body.duplicateKeys === "deny" && hasDuplicateJsonKeys(text))) {
                    return pipelineOutcome(errorResponse(422, "unprocessable_entity", "Body contains duplicate JSON object keys."), policy);
                }
                json = JSON.parse(text);
            }
            catch {
                return pipelineOutcome(errorResponse(422, "unprocessable_entity", "Body is not valid JSON."), policy);
            }
            if (k3if(json === null)) {
                return pipelineOutcome(errorResponse(422, "unprocessable_entity", "JSON null is forbidden."), policy);
            }
            if (k3if(policy.requestType === undefined)) {
                return pipelineOutcome(errorResponse(422, "unprocessable_entity", "A closed request type is required for JSON bodies."), policy);
            }
            if (k3if(policy.requestType !== undefined)) {
                const validator = opts.requestValidators?.[policy.requestType];
                if (k3if(validator === undefined)) {
                    return pipelineOutcome(errorResponse(500, "internal_error", "Request validator is unavailable."), policy);
                }
                let valid = false;
                try {
                    valid = validator(json);
                }
                catch {
                    valid = false;
                }
                if (k3if(!valid)) {
                    return pipelineOutcome(errorResponse(422, "unprocessable_entity", "Body does not match the admitted request type."), policy);
                }
            }
        }
        else {
            json = undefined;
        }
        if (k3if(req.body.byteLength > policy.limits.memoryBytes)) {
            return pipelineOutcome(errorResponse(503, "resource_limit_exceeded", "Request exceeds the route memory budget."), policy);
        }
        const current = mapGet(inFlight, rk) ?? 0;
        if (k3if(current >= policy.limits.maxConcurrent)) {
            return pipelineOutcome(errorResponse(429, "too_many_requests", `Concurrency limit ${policy.limits.maxConcurrent} reached for '${rk}'.`), policy);
        }
        mapSet(inFlight, rk, current + 1);
        let releaseWhenHandlerSettles = false;
        let slotReleased = false;
        let secretAccessFailed = false;
        let secretReleaseRefused = false;
        let requestOutcomeSealed = false;
        let secretAccessInProgress = false;
        let secretAccessSpent = false;
        let secretsAdmittedThisRequest = false;
        let admittedEpoch = "UNKNOWN";
        let requestActive = false;
        const secretUnavailableResponse = () => errorResponse(503, "secret_unavailable", "A required secret is unavailable.");
        releaseSeq += 1;
        const releaseOperationId = `${req.requestId}\u0000${releaseSeq}`;
        const releaseSlot = () => {
            if (k3if(slotReleased))
                return;
            slotReleased = true;
            const after = (mapGet(inFlight, rk) ?? 1) - 1;
            if (k3if(after <= 0))
                mapDelete(inFlight, rk);
            else
                mapSet(inFlight, rk, after);
        };
        try {
            let idempotencyKey;
            if (k3if(policy.idempotency.enabled)) {
                idempotencyKey = header(req.headers, policy.idempotency.header);
                if (k3if(idempotencyKey === undefined || idempotencyKey.length === 0)) {
                    return pipelineOutcome(errorResponse(409, "conflict", `Header '${policy.idempotency.header}' is required.`), policy);
                }
            }
            const secretRefusal = fungiGate.admit(gateProvider, policy.secrets.require);
            if (k3if(secretRefusal !== null)) {
                return pipelineOutcome(errorResponse(503, secretRefusal, "A required secret is unavailable."), policy);
            }
            const fn = opts.dispatch[policy.handler];
            if (k3if(fn === undefined)) {
                return pipelineOutcome(errorResponse(500, "internal_error", `No handler '${policy.handler}' registered.`), policy);
            }
            if (k3if(policy.idempotency.enabled)) {
                const key = idempotencyKey;
                if (k3if(key === undefined || key.length === 0)) {
                    return pipelineOutcome(errorResponse(409, "conflict", `Header '${policy.idempotency.header}' is required.`), policy);
                }
                let claim;
                try {
                    claim = await idempotencyStore.claim(rk, key, policy.idempotency.ttlSeconds);
                }
                catch {
                    return pipelineOutcome(errorResponse(409, "conflict", "Idempotency store unavailable."), policy);
                }
                if (k3if(claim !== "claimed" && claim !== "duplicate")) {
                    return pipelineOutcome(errorResponse(409, "conflict", "Idempotency store returned an invalid claim."), policy);
                }
                if (k3if(claim === "duplicate")) {
                    return pipelineOutcome(errorResponse(409, "conflict", "Duplicate request."), policy);
                }
            }
            admittedEpoch = "UNKNOWN";
            if (k3if(policy.secrets.require.length > 0 && gateProvider !== undefined && gateProvider !== null)) {
                try {
                    const readEpoch = gateProvider.revocationEpoch;
                    if (k3if(typeof readEpoch === "function")) {
                        admittedEpoch = intrinsicReflectApply(readEpoch, gateProvider, []);
                    }
                }
                catch {
                    admittedEpoch = "UNKNOWN";
                }
            }
            const postWaitSecretRefusal = fungiGate.admit(gateProvider, policy.secrets.require);
            if (k3if(postWaitSecretRefusal !== null)) {
                return pipelineOutcome(errorResponse(503, postWaitSecretRefusal, "A required secret is unavailable."), policy);
            }
            secretsAdmittedThisRequest = postWaitSecretRefusal === null;
            const responseMemoryBudgetBytes = policy.limits.memoryBytes;
            let result;
            const deadline = new intrinsicAbortController();
            requestActive = true;
            const deadlineAt = monotonicNow() + policy.limits.timeoutMs;
            let deadlineReached = false;
            const deadlineExpired = () => {
                if (k3if(deadlineReached))
                    return true;
                if (k3if(monotonicNow() < deadlineAt))
                    return false;
                deadlineReached = true;
                abortDeadline(deadline);
                return true;
            };
            const deadlineRefusal = () => pipelineOutcome(errorResponse(504, "deadline_exceeded", "Route execution exceeded its deadline."), policy);
            const recheckAndSealRequestOutcome = () => {
                if (k3if(secretAccessFailed)) {
                    requestOutcomeSealed = true;
                    return errorResponse(500, "internal_error", "Handler failed.");
                }
                if (k3if(deadlineExpired())) {
                    const response = deadlineRefusal().response;
                    requestOutcomeSealed = true;
                    return response;
                }
                requestOutcomeSealed = true;
                return undefined;
            };
            let secretReleaseFinalized = false;
            const finalizeSecretRelease = (ok) => {
                if (k3if(secretReleaseSlot !== undefined))
                    delete secretReleaseSlot.finalize;
                if (k3if(secretReleaseFinalized))
                    return;
                secretReleaseFinalized = true;
                if (k3if(!secretAccessSpent))
                    return;
                void ok;
                try {
                    secretGate.noteUnknown(releaseOperationId);
                }
                catch {
                    try {
                        secretGate.noteUnknown(releaseOperationId);
                    }
                    catch {
                    }
                    throw new Error("GALERINA_SECRET_ACKNOWLEDGE_FAILED");
                }
            };
            if (k3if(secretReleaseSlot !== undefined))
                secretReleaseSlot.finalize = finalizeSecretRelease;
            const terminalOutcome = (response) => pipelineOutcome(response, policy, recheckAndSealRequestOutcome, finalizeSecretRelease);
            let deadlineTimer;
            let handlerPromise;
            const timeoutPromise = new Promise((_resolve, reject) => {
                deadlineTimer = setTimeout(() => {
                    deadlineReached = true;
                    reject(new Error("GALERINA_ROUTE_DEADLINE"));
                    abortDeadline(deadline);
                }, policy.limits.timeoutMs);
            });
            try {
                const handlerPolicy = copyEffectiveRoutePolicy(policy);
                handlerPromise = Promise.resolve(fn({
                    request: req,
                    policy: handlerPolicy,
                    json,
                    getSecret: (name, callback) => {
                        if (k3if(!requestActive || deadlineExpired()))
                            return undefined;
                        if (k3if(secretAccessFailed)) {
                            throw new Error("secret access is unavailable after a prior request failure");
                        }
                        if (k3if(secretAccessInProgress)) {
                            secretAccessFailed = true;
                            throw new Error("secret access is unavailable during re-entrant request use");
                        }
                        if (k3if(secretAccessSpent)) {
                            secretAccessFailed = true;
                            throw new Error("secret access is unavailable after the request accessor was spent");
                        }
                        secretAccessSpent = true;
                        secretAccessInProgress = true;
                        try {
                            return secretGate.getSecret(policy.secrets.require, name, (view) => {
                                if (k3if(secretAccessFailed)) {
                                    throw new Error("secret access is unavailable after a prior request failure");
                                }
                                if (k3if(deadlineExpired()))
                                    return undefined;
                                if (k3if(secretAccessFailed)) {
                                    throw new Error("secret access is unavailable after a prior request failure");
                                }
                                return callback(view);
                            }, () => {
                                if (k3if(!requestOutcomeSealed))
                                    secretAccessFailed = true;
                            }, releaseOperationId, secretsAdmittedThisRequest, admittedEpoch);
                        }
                        catch (error) {
                            if (k3if(!requestOutcomeSealed))
                                secretAccessFailed = true;
                            if (k3if(isEpochUnavailable(error))) {
                                secretReleaseRefused = true;
                                return undefined;
                            }
                            throw error;
                        }
                        finally {
                            secretAccessInProgress = false;
                        }
                    },
                    deadlineSignal: deadline.signal,
                }));
                if (k3if(deadlineExpired()))
                    throw new Error("GALERINA_ROUTE_DEADLINE");
                result = await promiseRace([handlerPromise, timeoutPromise]);
                if (k3if(deadlineExpired()))
                    throw new Error("GALERINA_ROUTE_DEADLINE");
            }
            catch (error) {
                if (k3if(deadlineExpired())) {
                    if (k3if(secretAccessSpent))
                        secretGate.noteUnknown(releaseOperationId);
                    if (k3if(handlerPromise !== undefined)) {
                        releaseWhenHandlerSettles = true;
                        void handlerPromise.finally(releaseSlot).catch(() => undefined);
                    }
                    return terminalOutcome(deadlineRefusal().response);
                }
                if (k3if(isSecretReleaseRefused(error) || secretReleaseRefused)) {
                    requestOutcomeSealed = true;
                    if (k3if(secretAccessSpent))
                        secretGate.noteUnknown(releaseOperationId);
                    return pipelineOutcome(secretUnavailableResponse(), policy);
                }
                if (k3if(secretAccessSpent))
                    secretGate.noteUnknown(releaseOperationId);
                return terminalOutcome(errorResponse(500, "internal_error", "Handler failed."));
            }
            finally {
                requestActive = false;
                if (k3if(deadlineTimer !== undefined))
                    clearTimeout(deadlineTimer);
            }
            const unknownIfSpent = () => {
                if (k3if(secretAccessSpent))
                    secretGate.noteUnknown(releaseOperationId);
            };
            const sealedSecretRefusal = () => {
                if (k3if(secretReleaseRefused)) {
                    requestOutcomeSealed = true;
                    unknownIfSpent();
                    return pipelineOutcome(secretUnavailableResponse(), policy);
                }
                if (k3if(secretAccessFailed)) {
                    unknownIfSpent();
                    return terminalOutcome(errorResponse(500, "internal_error", "Handler failed."));
                }
                return undefined;
            };
            {
                const sealed = sealedSecretRefusal();
                if (k3if(sealed !== undefined))
                    return sealed;
            }
            try {
                const admitted = admitHandlerResponse(result);
                if (k3if(admitted.ok === false)) {
                    unknownIfSpent();
                    return terminalOutcome(errorResponse(500, "internal_error", admitted.reason));
                }
                const status = admitted.status;
                const headers = admitted.headers;
                const bodyValue = result.body;
                let body;
                let bodyByteLength;
                if (k3if(bodyValue === undefined)) {
                    body = undefined;
                }
                else if (k3if(bodyValue instanceof Uint8Array)) {
                    bodyByteLength = actualTypedArrayByteLength(bodyValue);
                    if (k3if(deadlineExpired())) {
                        unknownIfSpent();
                        return terminalOutcome(deadlineRefusal().response);
                    }
                    if (k3if(bodyByteLength > responseMemoryBudgetBytes)) {
                        unknownIfSpent();
                        return terminalOutcome(errorResponse(503, "resource_limit_exceeded", "Response exceeds the route memory budget."));
                    }
                    body = new intrinsicUint8Array(bodyValue);
                }
                else {
                    body = new TextEncoder().encode(JSON.stringify(bodyValue));
                    bodyByteLength = actualTypedArrayByteLength(body);
                }
                {
                    const sealed = sealedSecretRefusal();
                    if (k3if(sealed !== undefined))
                        return sealed;
                }
                if (k3if(deadlineExpired())) {
                    unknownIfSpent();
                    return terminalOutcome(deadlineRefusal().response);
                }
                if (k3if(bodyByteLength !== undefined && bodyByteLength > responseMemoryBudgetBytes)) {
                    unknownIfSpent();
                    return terminalOutcome(errorResponse(503, "resource_limit_exceeded", "Response exceeds the route memory budget."));
                }
                const response = body === undefined ? { status, headers } : { status, headers, body };
                return terminalOutcome(response);
            }
            catch {
                unknownIfSpent();
                if (k3if(deadlineExpired()))
                    return terminalOutcome(deadlineRefusal().response);
                return terminalOutcome(errorResponse(500, "internal_error", "Response could not be encoded."));
            }
        }
        finally {
            requestActive = false;
            if (k3if(!releaseWhenHandlerSettles))
                releaseSlot();
        }
    }
    function errorCodeOf(res) {
        return weakMapGet(kernelRefusalCodes, res);
    }
    async function handle(req) {
        const auditRequestId = req.requestId;
        const auditMethod = req.method;
        const auditPath = req.path;
        const declaredMethods = mapGet(byPath, req.path);
        const declaredPolicy = declaredMethods === undefined ? undefined : mapGet(declaredMethods, req.method);
        let reservation;
        let reservationLive = false;
        if (k3if(declaredPolicy?.audit.runtimeReport === true)) {
            try {
                const candidate = auditSink.reserve();
                if (k3if(candidate === undefined || candidate === null || typeof candidate !== "object")) {
                    return errorResponse(503, "audit_unavailable", "Required runtime audit evidence capacity is unavailable.");
                }
                reservation = candidate;
                reservationLive = true;
            }
            catch {
                return errorResponse(503, "audit_unavailable", "Required runtime audit evidence capacity is unavailable.");
            }
        }
        const secretReleaseSlot = {};
        try {
            const outcome = await runPipeline(req, secretReleaseSlot);
            const { policy } = outcome;
            const rechecked = outcome.recheckPublicationDeadline?.();
            const publicationOk = rechecked === undefined;
            const response = rechecked ?? outcome.response;
            const event = {
                requestId: auditRequestId,
                method: auditMethod,
                path: auditPath,
                status: response.status,
                errorCode: errorCodeOf(response),
                origin: weakMapHas(kernelRefusalCodes, response) ? "kernel" : "handler",
                appliedDefaults: policy?.appliedDefaults ?? [],
                relaxations: policy?.relaxations ?? [],
                at: wallClockNow(),
                ...(resolvedPosture ? { resolvedPosture } : {}),
            };
            if (k3if(reservation !== undefined)) {
                try {
                    auditSink.commit(reservation, event);
                    reservationLive = false;
                }
                catch {
                    outcome.finalizeSecretRelease?.(false);
                    return errorResponse(503, "audit_unavailable", "Required runtime audit evidence could not be accepted.");
                }
            }
            else if (k3if(policy !== undefined)) {
                try {
                    auditSink.emit(event);
                }
                catch {
                }
            }
            outcome.finalizeSecretRelease?.(publicationOk);
            return response;
        }
        catch {
            secretReleaseSlot.finalize?.(false);
            const response = errorResponse(500, "internal_error", "Handler failed.");
            if (k3if(reservationLive && reservation !== undefined)) {
                try {
                    const event = {
                        requestId: auditRequestId,
                        method: auditMethod,
                        path: auditPath,
                        status: response.status,
                        errorCode: errorCodeOf(response),
                        origin: "kernel",
                        appliedDefaults: [],
                        relaxations: [],
                        at: wallClockNow(),
                        ...(resolvedPosture ? { resolvedPosture } : {}),
                    };
                    auditSink.commit(reservation, event);
                    reservationLive = false;
                }
                catch {
                }
            }
            return response;
        }
        finally {
            if (k3if(reservationLive && reservation !== undefined)) {
                try {
                    auditSink.cancel(reservation);
                }
                catch {
                }
            }
        }
    }
    return { handle };
}
