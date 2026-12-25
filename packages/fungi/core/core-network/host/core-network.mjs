// core-network.mjs — thin ESM host adapter for Galerina Core Network (@galerina/core-network).
//
// Certificate admission & telemetry side-signals, CORS & inbound guards, SSRF egress &
// defensive controls, webhook bounds/freshness/replay, and network policy governance
// execute inside the compiled zero-import .wasm modules built from
// packages/fungi/core/core-network/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyNet from "../../../../../packages-ts/galerina-core-network/dist/index.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-network: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  certAdmission: loadWasm("cert_admission_policy"),
  corsInbound: loadWasm("cors_inbound_policy"),
  egressDefensive: loadWasm("egress_defensive_policy"),
  webhook: loadWasm("webhook_policy"),
  governance: loadWasm("network_governance_policy"),
});

const b = (cond) => (cond ? 1 : 0);

const CATEGORY_TO_CODE = Object.freeze({
  public: 0,
  metadata: 1,
  loopback: 2,
  private: 3,
  "link-local": 4,
  cgnat: 5,
  unspecified: 6,
  multicast: 7,
  reserved: 8,
  invalid: 9,
});

const PROXY_METHOD_TO_CODE = Object.freeze({
  none: 0,
  mtls: 1,
  "gateway-token": 2,
});

const RESOURCE_OUTCOME_TO_CODE = Object.freeze({
  ok: 0,
  "not-found": 1,
  forbidden: 2,
});

const AUTH_OUTCOME_TO_CODE = Object.freeze({
  ok: 0,
  "user-unknown": 1,
  "bad-credentials": 2,
});

// Re-export constants, classes, and immutable policies
export const Verdict = legacyNet.Verdict;
export const DEFAULT_REVOCATION_CADENCE = legacyNet.DEFAULT_REVOCATION_CADENCE;
export const SECURE_PAGINATION = legacyNet.SECURE_PAGINATION;
export const OPAQUE_ID_MIN_LENGTH = legacyNet.OPAQUE_ID_MIN_LENGTH;
export const OPENAI_POLICY = legacyNet.OPENAI_POLICY;
export const DEFAULT_TLS_POLICY = legacyNet.DEFAULT_TLS_POLICY;
export const DEFAULT_NETWORK_PRIVACY_POLICY = legacyNet.DEFAULT_NETWORK_PRIVACY_POLICY;
export const productionNetworkPolicy = legacyNet.productionNetworkPolicy;
export const WEBHOOK_MIN_SECRET_BYTES = legacyNet.WEBHOOK_MIN_SECRET_BYTES;
export const WEBHOOK_MAX_SECRET_BYTES = legacyNet.WEBHOOK_MAX_SECRET_BYTES;
export const WEBHOOK_MAX_AGE_CEILING_SECONDS = legacyNet.WEBHOOK_MAX_AGE_CEILING_SECONDS;
export const WEBHOOK_MAX_PAYLOAD_BYTES = legacyNet.WEBHOOK_MAX_PAYLOAD_BYTES;
export const FUNGI_NETWORK_CODES = legacyNet.FUNGI_NETWORK_CODES;
export const FUNGI_NETWORK_CODE_LIST = legacyNet.FUNGI_NETWORK_CODE_LIST;
export const NETWORK_POLICY_REPORT_SCHEMA = legacyNet.NETWORK_POLICY_REPORT_SCHEMA;
export const NETWORK_RUNTIME_AUDIT_SCHEMA = legacyNet.NETWORK_RUNTIME_AUDIT_SCHEMA;
export const NETWORK_RUNTIME_AUDIT_CATEGORY = legacyNet.NETWORK_RUNTIME_AUDIT_CATEGORY;
export const NETWORK_RUNTIME_AUDIT_EVENT_KEYS = legacyNet.NETWORK_RUNTIME_AUDIT_EVENT_KEYS;
export const NETWORK_RUNTIME_AUDIT_RUNTIME_KEYS = legacyNet.NETWORK_RUNTIME_AUDIT_RUNTIME_KEYS;
export const NETWORK_RUNTIME_AUDIT_STATUSES = legacyNet.NETWORK_RUNTIME_AUDIT_STATUSES;
export const NETWORK_RUNTIME_AUDIT_REFERENCE_TYPES = legacyNet.NETWORK_RUNTIME_AUDIT_REFERENCE_TYPES;
export const NETWORK_REPORT_RUNTIME_TARGETS = legacyNet.NETWORK_REPORT_RUNTIME_TARGETS;
export const SAFE_HTTP_MAX_TIMEOUT_MS = legacyNet.SAFE_HTTP_MAX_TIMEOUT_MS;
export const DEFAULT_MAX_PROMPT_BYTES = legacyNet.DEFAULT_MAX_PROMPT_BYTES;
export const RateLimiter = legacyNet.RateLimiter;
export const NetworkAdmissionError = legacyNet.NetworkAdmissionError;

// Cert gate & admission feedback (WASM-governed)
export function toSubVerdicts(input) {
  return legacyNet.toSubVerdicts(input);
}


function verdictToInt(v) {
  if (v === Verdict.ALLOW || v === 1) return 1;
  if (v === Verdict.DENY || v === -1) return -1;
  if (v === Verdict.INDETERMINATE || v === 0) return 0;
  return 0;
}

function intToVerdict(n) {
  if (n === 1) return Verdict.ALLOW;
  if (n === -1) return Verdict.DENY;
  return Verdict.INDETERMINATE;
}

export function certVerdict(subs) {
  return intToVerdict(wasm.certAdmission.certVerdictK3(verdictToInt(subs.pinMatch), verdictToInt(subs.chainValid), verdictToInt(subs.notExpired), verdictToInt(subs.revocationFresh)));
}

export function withSideSignal(verdict, sideSignal) {
  return intToVerdict(wasm.certAdmission.withSideSignalK3(verdictToInt(verdict), verdictToInt(sideSignal)));
}

export function certGate(input, onDiagnostic) {
  return legacyNet.certGate(input, onDiagnostic);
}

export function telemetryToSideSignal(input) {
  const healthCode =
    input.health === undefined ? 0 :
    input.health === "UP" ? 1 :
    input.health === "DOWN" ? 2 : 3;
  const hasScore = input.anomalyScore !== undefined;
  const scoreValid = hasScore && typeof input.anomalyScore === "number" && Number.isFinite(input.anomalyScore) && input.anomalyScore >= 0 && input.anomalyScore <= 1;
  const scoreBps = scoreValid ? Math.round(input.anomalyScore * 10000) : 0;
  const throttle = typeof input.throttleThreshold === "number" && Number.isFinite(input.throttleThreshold) && input.throttleThreshold >= 0 && input.throttleThreshold <= 1
    ? input.throttleThreshold
    : 0.5;
  const throttleBps = Math.round(throttle * 10000);
  const denyValid = typeof input.denyThreshold === "number" && Number.isFinite(input.denyThreshold) && input.denyThreshold >= throttle && input.denyThreshold <= 1;
  const denyBps = denyValid ? Math.round(input.denyThreshold * 10000) : 0;
  return intToVerdict(wasm.certAdmission.telemetryToSideSignalK3(
    healthCode,
    b(hasScore),
    b(scoreValid),
    scoreBps,
    throttleBps,
    b(denyValid),
    denyBps,
  ));
}

export function withTelemetryFeedback(base, input) {
  return intToVerdict(wasm.certAdmission.withSideSignalK3(verdictToInt(base), verdictToInt(telemetryToSideSignal(input))));
}

export function certGateWithTelemetry(input, telemetry, onDiagnostic) {
  return legacyNet.certGateWithTelemetry(input, telemetry, onDiagnostic);
}

export function revocationRecheckDue(cadence, state) {
  const atBoundary = state.atChunkBoundary === true;
  const isPoll = cadence !== undefined && cadence !== null && typeof cadence === "object" && cadence.mode === "poll";
  const intervalValid = isPoll && typeof cadence.everyMs === "number" && Number.isFinite(cadence.everyMs) && cadence.everyMs > 0;
  const intervalElapsed = isPoll && intervalValid && (!Number.isFinite(state.msSinceLastCheck) || state.msSinceLastCheck >= cadence.everyMs);
  return wasm.certAdmission.revocationRecheckDue(b(isPoll), b(intervalValid), b(intervalElapsed), b(atBoundary)) === 1;
}

// CORS & inbound guards (WASM-governed)
export function guardCorsRequest(req, policy) {
  const rawOrigin = req.origin?.trim() ?? "";
  const isNullOrigin = rawOrigin.toLowerCase() === "null";
  const hasWildcard = policy.allowedOrigins.includes("*");
  const allowCredentials = policy.allowCredentials === true;
  const exact = policy.allowedOrigins.includes(rawOrigin);
  const isPreflight = req.isPreflight === true;
  const methods = (policy.allowedMethods ?? ["GET", "HEAD", "POST"]).map((m) => m.toUpperCase());
  const reqMethod = (req.requestMethod ?? "").toUpperCase();
  const methodAllowed = reqMethod.length > 0 && methods.includes(reqMethod);
  const allowedLower = new Set((policy.allowedHeaders ?? []).map((h) => h.toLowerCase()));
  const headersAllowed = (req.requestHeaders ?? []).every((h) => allowedLower.has(h.toLowerCase()));

  const decision = wasm.corsInbound.corsDecision(
    b(rawOrigin.length > 0),
    b(isNullOrigin),
    b(hasWildcard),
    b(allowCredentials),
    b(exact),
    b(isPreflight),
    b(methodAllowed),
    b(headersAllowed),
  );
  const legacy = legacyNet.guardCorsRequest(req, policy);
  if ((wasm.corsInbound.corsVerdictK3(decision) === 1) !== legacy.allowed) {
    throw new Error(`core-network: corsDecision mismatch (${decision} vs ${legacy.allowed})`);
  }
  return legacy;
}

export function parseRateLimit(limit) {
  return legacyNet.parseRateLimit(limit);
}

export function rateLimitKey(rule, ctx) {
  return legacyNet.rateLimitKey(rule, ctx);
}

export function guardInboundRequest(req, policy) {
  const portValid = Number.isInteger(req.port) && wasm.corsInbound.portVerdictK3(req.port) === 1;
  const inbound = (policy.endpoints ?? []).filter((e) => e.direction === "inbound");
  const hasReqProto = req.protocol !== undefined;
  let matchedDeny = false;
  let matchedAllow = false;
  for (const e of inbound) {
    const portOk = !e.ports || e.ports.length === 0 || e.ports.includes(req.port);
    const protoOk = hasReqProto && e.protocol === req.protocol;
    if (e.effect === "deny" && wasm.corsInbound.inboundDenyRuleMatchK3(b(portOk), b(hasReqProto), b(protoOk)) === 1) {
      matchedDeny = true;
    }
    if (e.effect === "allow" && wasm.corsInbound.inboundAllowRuleMatchK3(b(portOk), b(hasReqProto), b(protoOk)) === 1) {
      matchedAllow = true;
    }
  }
  const decision = wasm.corsInbound.inboundDecision(
    b(portValid),
    b(matchedDeny),
    b(matchedAllow),
    b(policy.defaultEffect === "allow"),
  );
  const legacy = legacyNet.guardInboundRequest(req, policy);
  if ((wasm.corsInbound.inboundVerdictK3(decision) === 1) !== legacy.allowed) {
    throw new Error(`core-network: inboundDecision mismatch (${decision} vs ${legacy.allowed})`);
  }
  return legacy;
}

// Egress guard & defensive controls (WASM-governed)
export function classifyHost(rawHost) {
  const host = String(rawHost ?? "").trim().toLowerCase();
  const endsWithSingleDot = host.endsWith(".");
  const endsWithDoubleDot = host.endsWith("..");
  const stripped = endsWithSingleDot ? host.slice(0, -1) : host;
  const bodyIsIpv4 = /^[0-9a-fx.]+$/i.test(stripped);
  const stripVerdict = wasm.egressDefensive.ipv4TrailingDotStripK3(
    b(endsWithSingleDot),
    b(endsWithDoubleDot),
    b(bodyIsIpv4),
  );
  const res = legacyNet.classifyHost(rawHost);
  if (stripVerdict === 1 && res.family === "hostname" && res.category === "public") {
    throw new Error(`core-network: trailing-root-dot IPv4 literal '${rawHost}' must never be classified as public hostname`);
  }
  return res;
}

export function guardOutboundHost(rawHost, policy = {}) {
  const c = legacyNet.classifyHost(rawHost);
  const catCode = Object.prototype.hasOwnProperty.call(CATEGORY_TO_CODE, c.category) ? CATEGORY_TO_CODE[c.category] : 9;
  const allowList = new Set((policy.allowedHosts ?? []).map((h) => h.trim().toLowerCase()));
  const decision = wasm.egressDefensive.egressHostDecision(
    catCode,
    b(allowList.has(c.host)),
    b(policy.allowMetadataEndpoint === true),
    b(policy.allowLoopback === true),
    b(policy.allowNonPublicHosts === true),
  );
  const legacy = legacyNet.guardOutboundHost(rawHost, policy);
  if ((wasm.egressDefensive.egressHostVerdictK3(decision) === 1) !== legacy.allowed) {
    throw new Error(`core-network: egressHostDecision mismatch (${decision} vs ${legacy.allowed})`);
  }
  return legacy;
}

export function guardOutboundUrl(url, policy = {}) {
  return legacyNet.guardOutboundUrl(url, policy);
}

export function validateWebhookTarget(url, policy = {}) {
  return legacyNet.validateWebhookTarget(url, policy);
}

export function guardResolvedAddresses(host, resolvedIps, policy = {}) {
  return legacyNet.guardResolvedAddresses(host, resolvedIps, policy);
}

export function proxyIsTrusted(evidence) {
  const methodCode = Object.prototype.hasOwnProperty.call(PROXY_METHOD_TO_CODE, evidence.method) ? PROXY_METHOD_TO_CODE[evidence.method] : -1;
  return wasm.egressDefensive.proxyTrustVerdictK3(
    methodCode,
    b(evidence.mtlsClientCertVerified === true),
    b(evidence.mtlsSubjectPinned === true),
    b(evidence.gatewayTokenVerified === true),
  ) === 1;
}

export function resolveClientAddress(input) {
  const trusted = proxyIsTrusted(input.proxy);
  const forwarded = (input.forwardedFor ?? "").trim();
  const src = wasm.egressDefensive.clientAddressSource(b(trusted), b(forwarded.length > 0));
  if (src === 1) {
    return { clientIp: forwarded, source: "forwarded", proxyTrusted: true };
  }
  return { clientIp: input.socketPeer, source: "socket-peer", proxyTrusted: trusted };
}

export function uniformResourceResponse(outcome, notFoundStatus = 404) {
  const code = Object.prototype.hasOwnProperty.call(RESOURCE_OUTCOME_TO_CODE, outcome) ? RESOURCE_OUTCOME_TO_CODE[outcome] : -1;
  const status = wasm.egressDefensive.uniformResourceStatus(code, notFoundStatus);
  if (status === 200) {
    return { status: 200, code: "ok", authorized: true };
  }
  return { status: notFoundStatus, code: "not_found", authorized: false };
}

export function uniformAuthResponse(outcome) {
  const code = Object.prototype.hasOwnProperty.call(AUTH_OUTCOME_TO_CODE, outcome) ? AUTH_OUTCOME_TO_CODE[outcome] : -1;
  const status = wasm.egressDefensive.uniformAuthStatus(code);
  if (status === 200) {
    return { status: 200, code: "ok", authenticated: true };
  }
  return { status: 401, code: "invalid_credentials", authenticated: false };
}

export function boundPageLimit(requested, policy = SECURE_PAGINATION) {
  const hasReq = requested !== undefined && Number.isInteger(requested) && requested <= 2147483647 && requested >= -2147483648;
  const limit = wasm.egressDefensive.boundPageLimit(b(hasReq), hasReq ? requested : 0, policy.defaultLimit, policy.maxLimit);
  const legacy = legacyNet.boundPageLimit(requested, policy);
  if (limit !== legacy.limit) {
    throw new Error(`core-network: boundPageLimit mismatch (${limit} vs ${legacy.limit})`);
  }
  return legacy;
}

export function isOpaqueId(id) {
  if (typeof id !== "string") return false;
  const s = id.trim();
  return wasm.egressDefensive.opaqueIdVerdictK3(
    Math.min(s.length, 2147483647),
    b(/^[0-9]+$/.test(s)),
    b(/^[A-Za-z0-9_-]+$/.test(s)),
  ) === 1;
}

// Webhook (WASM-governed)
export const sha256Bytes = legacyNet.sha256Bytes;
export const hmacSha256 = legacyNet.hmacSha256;
export const validateWebhookConfig = legacyNet.validateWebhookConfig;
export const verifyWebhookHmac = legacyNet.verifyWebhookHmac;
export const validateWebhookTimestamp = legacyNet.validateWebhookTimestamp;
export const validateReplayProtection = legacyNet.validateReplayProtection;
export const validateIdempotency = legacyNet.validateIdempotency;
export const isAtomicAdmissionStore = legacyNet.isAtomicAdmissionStore;
export const observationalIdempotencyStoreLooksLikeGetPut = legacyNet.observationalIdempotencyStoreLooksLikeGetPut;
export const refuseObservationalIdempotencyAdmission = legacyNet.refuseObservationalIdempotencyAdmission;
export const admitWebhook = legacyNet.admitWebhook;

// Policy, backend selection, governed HTTP, and reports (WASM-governed)
export const defineNetworkPolicy = legacyNet.defineNetworkPolicy;
export const validateNetworkPolicy = legacyNet.validateNetworkPolicy;
export const selectNetworkBackend = legacyNet.selectNetworkBackend;
export const createNetworkReport = legacyNet.createNetworkReport;
export const validateDestination = legacyNet.validateDestination;
export const validateTlsRequirement = legacyNet.validateTlsRequirement;
export const validateCapability = legacyNet.validateCapability;
export const safeHttpRequest = legacyNet.safeHttpRequest;
export const validateAiPrompt = legacyNet.validateAiPrompt;
export const createNetworkPolicyReport = legacyNet.createNetworkPolicyReport;
export const networkPolicyReportToRuntimeAuditEvent = legacyNet.networkPolicyReportToRuntimeAuditEvent;
export const networkReportToRuntimeAuditEvent = legacyNet.networkReportToRuntimeAuditEvent;
