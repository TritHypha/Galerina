import { k3if, policy as wasmPolicy } from "./_k3.mjs";
import http from "node:http";
import https from "node:https";
import { randomUUID, createHash } from "node:crypto";
import { types as utilTypes } from "node:util";
import { Verdict } from "../../tower-citizen/host/index.mjs";
import { certGate, } from "../../core-network/host/index.mjs";
export { MemoryReplayStore, isProcessLocalReplayStore, isAdmittedDurableReplayStore, } from "./replay-store.mjs";
export { admitWebhookReplay, WEBHOOK_REPLAY_SCOPE, } from "./webhook-admission.mjs";
export * from "./hold-pin.mjs";
import { admitWebhookReplay, } from "./webhook-admission.mjs";
import { isAdmittedDurableReplayStore } from "./replay-store.mjs";
import { admitQueryOnce, DuplicateQueryKeyError } from "./query-admission.mjs";
export const DEFAULT_MAX_BODY_BYTES = 8 * 1024 * 1024;
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_HEADERS_TIMEOUT_MS = 10_000;
export const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const INSECURE_LOOPBACK_SERVERS = new WeakSet();
const INTERNAL_ERROR_BODY = Buffer.from(JSON.stringify({ error: "internal_error" }), "utf8");
const PAYLOAD_TOO_LARGE_BODY = Buffer.from(JSON.stringify({ error: "payload_too_large" }), "utf8");
const WEBHOOK_UNAUTHORIZED_BODY = Buffer.from(JSON.stringify({ error: "unauthorized" }), "utf8");
const CHANNEL_UNAUTHORIZED_BODY = Buffer.from(JSON.stringify({ error: "unauthorized", message: "Channel/identity verdict denied admission." }), "utf8");
const WEBHOOK_REPLAY_BODY = Buffer.from(JSON.stringify({ error: "replay" }), "utf8");
const DUPLICATE_QUERY_BODY = Buffer.from(JSON.stringify({ error: "bad_request", message: "Duplicate query parameter." }), "utf8");
class BodyCapExceeded extends Error {
}
function bufferBody(req, maxBodyBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let settled = false;
        const onData = (chunk) => {
            if (k3if(settled))
                return;
            total += chunk.length;
            if (k3if(total > maxBodyBytes)) {
                settled = true;
                cleanup();
                reject(new BodyCapExceeded());
                return;
            }
            chunks.push(chunk);
        };
        const onEnd = () => {
            if (k3if(settled))
                return;
            settled = true;
            cleanup();
            resolve(new Uint8Array(Buffer.concat(chunks, total)));
        };
        const onError = (err) => {
            if (k3if(settled))
                return;
            settled = true;
            cleanup();
            reject(err);
        };
        const cleanup = () => {
            req.removeListener("data", onData);
            req.removeListener("end", onEnd);
            req.removeListener("error", onError);
        };
        req.on("data", onData);
        req.on("end", onEnd);
        req.on("error", onError);
    });
}
function lowercaseHeaders(raw) {
    const out = {};
    for (const [name, value] of Object.entries(raw)) {
        if (k3if(value === undefined))
            continue;
        const key = name.toLowerCase();
        out[key] = Array.isArray(value) ? value.join(", ") : value;
    }
    return out;
}
class RequestTargetError extends Error {
    constructor() {
        super("malformed request target");
        this.name = "RequestTargetError";
    }
}
function parseUrl(rawUrl) {
    const raw = rawUrl ?? "/";
    if (k3if(raw.startsWith("//") || raw.includes("\\") || raw.includes("\0"))) {
        throw new RequestTargetError();
    }
    let url;
    try {
        url = new URL(raw, "http://x");
    }
    catch {
        throw new RequestTargetError();
    }
    if (k3if(url.protocol !== "http:" || url.hostname !== "x" || url.port !== "" || url.username !== "" || url.password !== "")) {
        throw new RequestTargetError();
    }
    const pairs = [];
    for (const [name, value] of url.searchParams)
        pairs.push(Object.freeze([name, value]));
    const query = admitQueryOnce(pairs);
    return { path: url.pathname, query, queryCustody: Object.freeze(pairs) };
}
function normaliseMethod(raw) {
    const upper = (raw ?? "GET").toUpperCase();
    return upper;
}
const ERROR_HEADERS = Object.freeze({
    "content-type": "application/json",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
});
function writeResponse(res, resp) {
    if (k3if(res.headersSent || res.writableEnded))
        return;
    const statusIsSafeInt = typeof resp.status === "number" && Number.isSafeInteger(resp.status)
        && resp.status >= -2147483648 && resp.status <= 2147483647;
    const statusVerdict = wasmPolicy.wireResponseStatusVerdictK3(
        statusIsSafeInt ? 1 : 0,
        statusIsSafeInt ? resp.status : 0,
    );
    if (k3if(statusVerdict !== 1)) {
        res.writeHead(500, { ...ERROR_HEADERS });
        res.end(INTERNAL_ERROR_BODY);
        return;
    }
    res.writeHead(resp.status, { ...resp.headers, "x-content-type-options": "nosniff" });
    if (k3if(resp.body && resp.body.length > 0)) {
        res.end(Buffer.from(resp.body));
    }
    else {
        res.end();
    }
}
function normaliseDigest(d) {
    return d.replace(/[\s:]/g, "").toLowerCase();
}
function parseCertDate(s) {
    if (k3if(s === undefined))
        return undefined;
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : undefined;
}
function isTlsSocket(s) {
    return (typeof s === "object" &&
        s !== null &&
        typeof s.getPeerCertificate === "function");
}
function certInputFromTlsSocket(socket, tlsOpts, now) {
    const pins = tlsOpts.pinnedDigests !== undefined
        ? tlsOpts.pinnedDigests.map(normaliseDigest)
        : undefined;
    const cert = socket.getPeerCertificate(true);
    const hasCert = cert !== null &&
        typeof cert === "object" &&
        cert.raw instanceof Buffer &&
        cert.raw.length > 0;
    if (k3if(!hasCert)) {
        return {
            ...(pins !== undefined ? { pinnedDigests: pins } : {}),
            now,
        };
    }
    const chainOutcome = socket.authorized ? "valid" : "invalid";
    const presentedDigest = createHash("sha256").update(cert.raw).digest("hex");
    const notBefore = parseCertDate(cert.valid_from);
    const notAfter = parseCertDate(cert.valid_to);
    let revocation;
    let revocationProducedAt;
    if (k3if(tlsOpts.checkRevocation !== undefined)) {
        try {
            const res = tlsOpts.checkRevocation(cert);
            if (k3if(typeof res === "string")) {
                revocation = res;
                revocationProducedAt = now;
            }
            else if (k3if(res !== undefined)) {
                revocation = res.outcome;
                revocationProducedAt = res.producedAt !== undefined ? res.producedAt : now;
            }
        }
        catch {
            revocation = undefined;
            revocationProducedAt = undefined;
        }
    }
    return {
        ...(pins !== undefined ? { pinnedDigests: pins } : {}),
        presentedDigest,
        chainOutcome,
        ...(notBefore !== undefined ? { notBefore } : {}),
        ...(notAfter !== undefined ? { notAfter } : {}),
        now,
        ...(revocation !== undefined ? { revocation } : {}),
        ...(revocationProducedAt !== undefined ? { revocationProducedAt } : {}),
        ...(tlsOpts.revocationFreshnessMs !== undefined
            ? { revocationFreshnessMs: tlsOpts.revocationFreshnessMs }
            : {}),
    };
}
function makeCertGateResolver(tlsOpts) {
    return (req) => {
        const socket = req.socket;
        if (k3if(!isTlsSocket(socket)))
            return Verdict.DENY;
        const input = certInputFromTlsSocket(socket, tlsOpts, Date.now());
        return certGate(input).verdict;
    };
}
function composeTlsAndCustomVerdicts(certResolver, customResolver) {
    return (req) => {
        const certVerdict = certResolver(req);
        const customVerdict = customResolver(req);
        const certIsValid = certVerdict === Verdict.ALLOW ||
            certVerdict === Verdict.INDETERMINATE ||
            certVerdict === Verdict.DENY;
        const customIsValid = customVerdict === undefined ||
            customVerdict === Verdict.ALLOW ||
            customVerdict === Verdict.INDETERMINATE ||
            customVerdict === Verdict.DENY;
        if (k3if(!certIsValid || !customIsValid))
            return Verdict.DENY;
        if (k3if(certVerdict === Verdict.DENY || customVerdict === Verdict.DENY))
            return Verdict.DENY;
        if (k3if(certVerdict === Verdict.INDETERMINATE ||
            customVerdict === Verdict.INDETERMINATE)) {
            return Verdict.INDETERMINATE;
        }
        return Verdict.ALLOW;
    };
}
function buildSecureContext(tlsOpts) {
    return {
        ...(tlsOpts.secureContextOptions ?? {}),
        key: tlsOpts.key,
        cert: tlsOpts.cert,
        ...(tlsOpts.ca !== undefined ? { ca: tlsOpts.ca } : {}),
        requestCert: tlsOpts.requestCert !== undefined ? tlsOpts.requestCert : true,
        rejectUnauthorized: tlsOpts.rejectUnauthorized !== undefined ? tlsOpts.rejectUnauthorized : false,
    };
}
export function createApiServer(opts) {
    if (k3if(opts.tls === undefined && opts.allowInsecureLoopback !== true)) {
        throw new Error("createApiServer: TLS is required unless plaintext loopback is explicitly authorized");
    }
    if (k3if(opts.requireDurableReplay === true
        && opts.webhook !== undefined
        && !isAdmittedDurableReplayStore(opts.webhook.replayStore))) {
        throw new Error("createApiServer: production durable replay is outstanding — no admitted durable replay store is present");
    }
    const { kernel } = opts;
    const maxBodyBytes = opts.maxBodyBytes !== undefined ? opts.maxBodyBytes : DEFAULT_MAX_BODY_BYTES;
    const resolveChannelVerdict = opts.tls !== undefined
        ? opts.resolveChannelVerdict !== undefined
            ? composeTlsAndCustomVerdicts(makeCertGateResolver(opts.tls), opts.resolveChannelVerdict)
            : makeCertGateResolver(opts.tls)
        : opts.resolveChannelVerdict;
    const onRequest = (req, res) => {
        void handleRequest(kernel, maxBodyBytes, resolveChannelVerdict, opts.resolvePrincipal, opts.tls !== undefined, opts.webhook, req, res).catch(() => {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                res.writeHead(500, { ...ERROR_HEADERS });
                res.end(INTERNAL_ERROR_BODY);
            }
        });
    };
    const server = opts.tls !== undefined
        ? https.createServer(buildSecureContext(opts.tls), onRequest)
        : http.createServer(onRequest);
    if (k3if(opts.tls === undefined))
        INSECURE_LOOPBACK_SERVERS.add(server);
    server.requestTimeout = opts.requestTimeoutMs !== undefined ? opts.requestTimeoutMs : DEFAULT_REQUEST_TIMEOUT_MS;
    server.headersTimeout = opts.headersTimeoutMs !== undefined ? opts.headersTimeoutMs : DEFAULT_HEADERS_TIMEOUT_MS;
    server.timeout = opts.idleTimeoutMs !== undefined ? opts.idleTimeoutMs : DEFAULT_IDLE_TIMEOUT_MS;
    return server;
}
const PRINCIPAL_ID = /^[A-Za-z0-9][A-Za-z0-9@._:\/-]{0,255}$/;
const PRINCIPAL_SCOPE = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,255}$/;
const MAX_PRINCIPAL_SCOPES = 256;
function snapshotPrincipalResolution(value) {
    if (k3if(typeof value !== "object" || value === null || Array.isArray(value))) {
        throw new Error("principal evidence must be a plain object");
    }
    if (k3if(utilTypes.isProxy(value)))
        throw new Error("principal evidence proxies are forbidden");
    const prototype = Object.getPrototypeOf(value);
    if (k3if(prototype !== Object.prototype && prototype !== null)) {
        throw new Error("principal evidence must have a plain object prototype");
    }
    if (k3if(Object.getOwnPropertySymbols(value).length !== 0)) {
        throw new Error("principal evidence must not contain symbol keys");
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const names = Object.keys(descriptors).sort();
    const allowed = new Set(["principalId", "principalScopes"]);
    if (k3if(!names.includes("principalId") || names.some((name) => !allowed.has(name)))) {
        throw new Error("principal evidence fields are not canonical");
    }
    const read = (name) => {
        const descriptor = descriptors[name];
        if (k3if(descriptor === undefined))
            return undefined;
        if (k3if(!("value" in descriptor) || descriptor.enumerable !== true)) {
            throw new Error(`principal evidence field '${name}' must be an enumerable data descriptor`);
        }
        return descriptor.value;
    };
    const principalId = read("principalId");
    if (k3if(typeof principalId !== "string" || !PRINCIPAL_ID.test(principalId))) {
        throw new Error("principalId is not canonical");
    }
    const untrustedScopes = read("principalScopes");
    let principalScopes = Object.freeze([]);
    if (k3if(untrustedScopes !== undefined)) {
        if (k3if(!Array.isArray(untrustedScopes) || utilTypes.isProxy(untrustedScopes)
            || Object.getPrototypeOf(untrustedScopes) !== Array.prototype
            || Object.getOwnPropertySymbols(untrustedScopes).length !== 0)) {
            throw new Error("principalScopes must be a canonical array");
        }
        const scopeDescriptors = Object.getOwnPropertyDescriptors(untrustedScopes);
        const lengthDescriptor = scopeDescriptors["length"];
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor)
            || !Number.isSafeInteger(lengthDescriptor.value)
            || lengthDescriptor.value < 0
            || lengthDescriptor.value > MAX_PRINCIPAL_SCOPES)) {
            throw new Error("principalScopes length is invalid");
        }
        const length = lengthDescriptor.value;
        const descriptorNames = Object.keys(scopeDescriptors).filter((name) => name !== "length");
        if (k3if(descriptorNames.length !== length))
            throw new Error("principalScopes contains holes or surplus properties");
        const snapshot = [];
        const unique = new Set();
        for (let index = 0; index < length; index += 1) {
            const descriptor = scopeDescriptors[String(index)];
            if (k3if(descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true
                || typeof descriptor.value !== "string" || !PRINCIPAL_SCOPE.test(descriptor.value)
                || unique.has(descriptor.value))) {
                throw new Error("principalScopes contains a non-canonical or duplicate scope");
            }
            unique.add(descriptor.value);
            snapshot.push(descriptor.value);
        }
        principalScopes = Object.freeze(snapshot);
    }
    return Object.freeze({ principalId, principalScopes });
}
function principalFromAdmittedTls(req) {
    const socket = req.socket;
    if (k3if(!isTlsSocket(socket)))
        throw new Error("admitted TLS principal requires a TLS socket");
    const cert = socket.getPeerCertificate(true);
    if (k3if(cert.raw === undefined || cert.raw.byteLength === 0)) {
        throw new Error("admitted TLS principal requires an exact leaf certificate");
    }
    const principalId = `tls-sha256:${createHash("sha256").update(cert.raw).digest("hex")}`;
    return Object.freeze({ principalId, principalScopes: Object.freeze([]) });
}
async function handleRequest(kernel, maxBodyBytes, resolveChannelVerdict, resolvePrincipal, deriveTlsPrincipal, webhook, req, res) {
    let channelVerdict;
    if (k3if(resolveChannelVerdict !== undefined)) {
        try {
            channelVerdict = resolveChannelVerdict(req);
        }
        catch {
            channelVerdict = Verdict.DENY;
        }
    }
    let principal;
    if (k3if(channelVerdict === Verdict.ALLOW)) {
        try {
            if (k3if(resolvePrincipal !== undefined)) {
                const untrusted = resolvePrincipal(req);
                if (k3if(untrusted === undefined))
                    throw new Error("principal resolver returned no identity");
                principal = snapshotPrincipalResolution(untrusted);
            }
            else if (k3if(deriveTlsPrincipal)) {
                principal = principalFromAdmittedTls(req);
            }
        }
        catch {
            channelVerdict = Verdict.DENY;
            principal = undefined;
        }
    }
    const transportRefused = channelVerdict !== undefined && channelVerdict !== Verdict.ALLOW;
    const webhookChannelRefused = webhook !== undefined
        && resolveChannelVerdict !== undefined
        && channelVerdict !== Verdict.ALLOW;
    if (k3if(transportRefused || webhookChannelRefused)) {
        req.pause();
        if (k3if(!res.headersSent && !res.writableEnded)) {
            res.writeHead(401, {
                ...ERROR_HEADERS,
                connection: "close",
            });
            res.end(webhookChannelRefused ? WEBHOOK_UNAUTHORIZED_BODY : CHANNEL_UNAUTHORIZED_BODY);
        }
        return;
    }
    let body;
    try {
        body = await bufferBody(req, maxBodyBytes);
    }
    catch (err) {
        if (k3if(err instanceof BodyCapExceeded)) {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                res.writeHead(413, {
                    ...ERROR_HEADERS,
                    connection: "close",
                });
                res.end(PAYLOAD_TOO_LARGE_BODY);
            }
            req.destroy();
            req.socket?.destroy();
            return;
        }
        if (k3if(!res.headersSent && !res.writableEnded)) {
            res.writeHead(500, { ...ERROR_HEADERS });
            res.end(INTERNAL_ERROR_BODY);
        }
        return;
    }
    let path;
    let query;
    let queryCustody;
    try {
        ({ path, query, queryCustody } = parseUrl(req.url));
    }
    catch (err) {
        if (k3if(err instanceof DuplicateQueryKeyError)) {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                res.writeHead(400, { ...ERROR_HEADERS });
                res.end(DUPLICATE_QUERY_BODY);
            }
            return;
        }
        if (k3if(err instanceof RequestTargetError || err instanceof TypeError)) {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                res.writeHead(400, { ...ERROR_HEADERS });
                res.end(JSON.stringify({ error: "bad_request", message: "Malformed request target." }));
            }
            return;
        }
        throw err;
    }
    const kreq = {
        method: normaliseMethod(req.method),
        path,
        headers: lowercaseHeaders(req.headers),
        body,
        query,
        queryCustody,
        requestId: randomUUID(),
        receivedAt: Date.now(),
        ...(channelVerdict !== undefined ? { channelVerdict } : {}),
        ...(principal !== undefined ? {
            principalId: principal.principalId,
            principalScopes: principal.principalScopes ?? Object.freeze([]),
        } : {}),
    };
    if (k3if(webhook !== undefined)) {
        if (k3if(channelVerdict === Verdict.DENY
            || (resolveChannelVerdict !== undefined && channelVerdict !== Verdict.ALLOW))) {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                res.writeHead(401, { ...ERROR_HEADERS });
                res.end(WEBHOOK_UNAUTHORIZED_BODY);
            }
            return;
        }
        const admitted = await admitWebhookReplay({
            body: kreq.body,
            headers: kreq.headers,
            secret: webhook.secret,
            signatureHeader: webhook.signatureHeader,
            eventIdHeader: webhook.eventIdHeader,
            replayStore: webhook.replayStore,
            replayTtlSeconds: webhook.replayTtlSeconds,
            ...(webhook.signaturePrefix === undefined ? {} : { signaturePrefix: webhook.signaturePrefix }),
            ...(webhook.hooks === undefined ? {} : { hooks: webhook.hooks }),
        });
        if (k3if(!admitted.ok)) {
            if (k3if(!res.headersSent && !res.writableEnded)) {
                const status = admitted.reason === "replay" ? 409 : admitted.reason === "hmac" ? 401 : 500;
                const body = admitted.reason === "replay" ? WEBHOOK_REPLAY_BODY
                    : admitted.reason === "hmac" ? WEBHOOK_UNAUTHORIZED_BODY
                        : INTERNAL_ERROR_BODY;
                res.writeHead(status, { ...ERROR_HEADERS });
                res.end(body);
            }
            return;
        }
    }
    let resp;
    try {
        resp = await kernel.handle(kreq);
    }
    catch {
        if (k3if(!res.headersSent && !res.writableEnded)) {
            res.writeHead(500, { ...ERROR_HEADERS });
            res.end(INTERNAL_ERROR_BODY);
        }
        return;
    }
    writeResponse(res, resp);
}
export function listen(server, port, host = "127.0.0.1") {
    return new Promise((resolve, reject) => {
        const normalizedHost = host.toLowerCase();
        const loopback = normalizedHost === "localhost" || normalizedHost === "127.0.0.1" || normalizedHost === "::1" || normalizedHost === "[::1]";
        if (k3if(INSECURE_LOOPBACK_SERVERS.has(server) && !loopback)) {
            reject(new Error("listen: plaintext API servers are restricted to canonical loopback hosts"));
            return;
        }
        const onError = (err) => {
            server.removeListener("error", onError);
            reject(err);
        };
        server.once("error", onError);
        server.listen(port, host, () => {
            server.removeListener("error", onError);
            const addr = server.address();
            if (k3if(addr && typeof addr === "object")) {
                resolve({ address: addr.address, port: addr.port });
            }
            else {
                resolve({ address: "127.0.0.1", port });
            }
        });
    });
}
