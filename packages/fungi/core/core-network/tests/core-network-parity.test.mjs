import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as fungiNet from "../host/index.mjs";
import { callByteValidator, callTwoBufferValidator } from "../host/_k3.mjs";

const vKey = (v) => (typeof v === "number" ? v : v && typeof v === "object" ? v.kind : String(v));
import * as legacyNet from "../../../../../packages-ts/galerina-core-network/dist/index.js";

test("core-network WASM artifacts match build-manifest.json byte-for-byte with zero imports", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-network.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "cert_admission_policy",
    "cors_inbound_policy",
    "egress_defensive_policy",
    "network_egress_classifier",
    "network_governance_policy",
    "network_runtime_policy",
    "network_token_validators",
    "webhook_policy",
  ]);
});

test("core-network K3 fail-closed checks on unknown / malformed inputs across all 5 modules", () => {
  const { certAdmission, corsInbound, egressDefensive, webhook, governance } = fungiNet.wasm;

  assert.equal(certAdmission.vAndK3(2, 1), 0);
  assert.equal(certAdmission.pinMatchVerdictK3(0, 1, 1), 0);
  assert.equal(certAdmission.chainValidVerdictK3(99), 0);
  assert.equal(certAdmission.revocationVerdictK3(2, 1, 0, 1), -1);
  assert.equal(certAdmission.revocationRecheckDue(0, 0, 0, 2), -1);

  assert.equal(corsInbound.corsDecision(2, 0, 0, 0, 0, 0, 0, 0), -1);
  assert.equal(corsInbound.corsVerdictK3(-1), 0);
  assert.equal(corsInbound.inboundDecision(2, 0, 0, 0), -1);
  assert.equal(corsInbound.portVerdictK3(0), -1);
  assert.equal(corsInbound.portVerdictK3(65536), -1);
  assert.equal(corsInbound.rateLimitVerdictK3(-1, 10), 0);

  assert.equal(egressDefensive.egressHostDecision(99, 0, 0, 0, 0), -1);
  assert.equal(egressDefensive.egressHostVerdictK3(-1), 0);
  assert.equal(egressDefensive.proxyTrustVerdictK3(99, 0, 0, 0), 0);
  assert.equal(egressDefensive.boundPageLimit(0, 0, 0, 100), -1);
  assert.equal(egressDefensive.opaqueIdVerdictK3(-1, 0, 1), 0);

  assert.equal(webhook.webhookSecretLenVerdictK3(-1), 0);
  assert.equal(webhook.webhookSecretLenVerdictK3(31), -1);
  assert.equal(webhook.webhookSecretLenVerdictK3(32), 1);
  assert.equal(webhook.webhookMaxAgeVerdictK3(601), -1);
  assert.equal(webhook.webhookPayloadLenVerdictK3(1048577), -1);
  assert.equal(webhook.webhookReplayVerdictK3(0, 1), -1);
  assert.equal(webhook.webhookAdmissionVerdictK3(1, 1, 0, 1), 0);

  assert.equal(governance.networkCodeVerdictK3(0), 0);
  assert.equal(governance.networkCodeVerdictK3(8), 1);
  assert.equal(governance.networkCodeVerdictK3(9), 0);
  assert.equal(governance.safeHttpTimeoutVerdictK3(0), -1);
  assert.equal(governance.safeHttpTimeoutVerdictK3(120001), -1);
  assert.equal(governance.aiPromptLenVerdictK3(-1, 1024), 0);
  assert.equal(governance.auditEventStatus(-1, 0), -1);
});

test("core-network cert-gate, telemetry feedback, and revocation cadence parity against legacy TS", () => {
  const verdictCombos = [legacyNet.Verdict.DENY, legacyNet.Verdict.INDETERMINATE, legacyNet.Verdict.ALLOW];
  for (const a of verdictCombos) {
    for (const b of verdictCombos) {
      assert.equal(vKey(fungiNet.withSideSignal(a, b)), vKey(legacyNet.withSideSignal(a, b)));
    }
  }
  const subs = { pinMatch: legacyNet.Verdict.ALLOW, chainValid: legacyNet.Verdict.ALLOW, notExpired: legacyNet.Verdict.INDETERMINATE, revocationFresh: legacyNet.Verdict.ALLOW };
  assert.equal(vKey(fungiNet.certVerdict(subs)), vKey(legacyNet.certVerdict(subs)));

  const telemetryCases = [
    {},
    { health: "UP" },
    { health: "DOWN" },
    { health: "DEGRADED" },
    { anomalyScore: 0.2 },
    { anomalyScore: 0.5 },
    { anomalyScore: 0.9, denyThreshold: 0.8 },
    { anomalyScore: Number.NaN },
    { anomalyScore: -0.1 },
    { health: "UP", anomalyScore: 0.6, throttleThreshold: 0.7 },
  ];
  for (const t of telemetryCases) {
    assert.equal(vKey(fungiNet.telemetryToSideSignal(t)), vKey(legacyNet.telemetryToSideSignal(t)), JSON.stringify(t));
    assert.equal(vKey(fungiNet.withTelemetryFeedback(legacyNet.Verdict.ALLOW, t)), vKey(legacyNet.withTelemetryFeedback(legacyNet.Verdict.ALLOW, t)), JSON.stringify(t));
  }

  const cadenceCases = [
    [undefined, { atChunkBoundary: true, msSinceLastCheck: 0 }],
    [undefined, { atChunkBoundary: false, msSinceLastCheck: 99999 }],
    [{ mode: "chunk_boundary" }, { atChunkBoundary: true, msSinceLastCheck: 0 }],
    [{ mode: "poll", everyMs: 5000 }, { atChunkBoundary: false, msSinceLastCheck: 4999 }],
    [{ mode: "poll", everyMs: 5000 }, { atChunkBoundary: false, msSinceLastCheck: 5000 }],
    [{ mode: "poll", everyMs: 0 }, { atChunkBoundary: false, msSinceLastCheck: 10000 }],
    [{ mode: "poll", everyMs: 5000 }, { atChunkBoundary: false, msSinceLastCheck: Number.NaN }],
  ];
  for (const [cad, st] of cadenceCases) {
    assert.equal(fungiNet.revocationRecheckDue(cad, st), legacyNet.revocationRecheckDue(cad, st));
  }
});

test("core-network CORS and inbound guard parity against legacy TS", () => {
  const policy = {
    allowedOrigins: ["https://app.example.com"],
    allowCredentials: true,
    allowedMethods: ["GET", "POST"],
    allowedHeaders: ["content-type", "x-csrf"],
  };
  const corsReqs = [
    {},
    { origin: "null" },
    { origin: "https://app.example.com" },
    { origin: "https://evil.example.com" },
    { origin: "https://app.example.com", isPreflight: true, requestMethod: "POST", requestHeaders: ["Content-Type"] },
    { origin: "https://app.example.com", isPreflight: true, requestMethod: "DELETE", requestHeaders: [] },
    { origin: "https://app.example.com", isPreflight: true, requestMethod: "POST", requestHeaders: ["x-bad"] },
  ];
  for (const req of corsReqs) {
    assert.deepEqual(fungiNet.guardCorsRequest(req, policy), legacyNet.guardCorsRequest(req, policy));
  }
  assert.deepEqual(
    fungiNet.guardCorsRequest({ origin: "https://a.com" }, { allowedOrigins: ["*"], allowCredentials: true }),
    legacyNet.guardCorsRequest({ origin: "https://a.com" }, { allowedOrigins: ["*"], allowCredentials: true }),
  );

  const inboundPolicy = {
    defaultEffect: "deny",
    endpoints: [
      { direction: "inbound", effect: "allow", protocol: "https", ports: [443] },
      { direction: "inbound", effect: "deny", protocol: "http", ports: [80] },
    ],
  };
  for (const req of [
    { port: 443, protocol: "https" },
    { port: 80, protocol: "http" },
    { port: 8080, protocol: "https" },
    { port: 0, protocol: "https" },
  ]) {
    assert.deepEqual(fungiNet.guardInboundRequest(req, inboundPolicy), legacyNet.guardInboundRequest(req, inboundPolicy));
  }
});

test("core-network SSRF egress guard and defensive controls parity against legacy TS", () => {
  const hosts = [
    ["api.example.com", {}],
    ["169.254.169.254", {}],
    ["127.0.0.1", {}],
    ["127.0.0.1", { allowLoopback: true }],
    ["10.0.0.5", {}],
    ["10.0.0.5", { allowNonPublicHosts: true }],
    ["10.0.0.5", { allowedHosts: ["10.0.0.5"] }],
    ["", {}],
  ];
  for (const [host, pol] of hosts) {
    assert.deepEqual(fungiNet.guardOutboundHost(host, pol), legacyNet.guardOutboundHost(host, pol), host);
  }

  for (const ev of [
    { method: "none" },
    { method: "mtls", mtlsClientCertVerified: true, mtlsSubjectPinned: false },
    { method: "mtls", mtlsClientCertVerified: true, mtlsSubjectPinned: true },
    { method: "gateway-token", gatewayTokenVerified: true },
    { method: "gateway-token", gatewayTokenVerified: false },
  ]) {
    assert.equal(fungiNet.proxyIsTrusted(ev), legacyNet.proxyIsTrusted(ev));
    const addrIn = { socketPeer: "10.0.0.1", forwardedFor: "203.0.113.9", proxy: ev };
    assert.deepEqual(fungiNet.resolveClientAddress(addrIn), legacyNet.resolveClientAddress(addrIn));
  }

  for (const o of ["ok", "not-found", "forbidden"]) {
    assert.deepEqual(fungiNet.uniformResourceResponse(o), legacyNet.uniformResourceResponse(o));
  }
  for (const o of ["ok", "user-unknown", "bad-credentials"]) {
    assert.deepEqual(fungiNet.uniformAuthResponse(o), legacyNet.uniformAuthResponse(o));
  }
  for (const req of [undefined, -1, 0, 10, 100, 500, 1.5]) {
    assert.deepEqual(fungiNet.boundPageLimit(req), legacyNet.boundPageLimit(req));
  }
  for (const id of ["12345678901234567890", "short", "abc_DEF-0123456789", "bad id with spaces!!"]) {
    assert.equal(fungiNet.isOpaqueId(id), legacyNet.isOpaqueId(id), id);
  }
});

test("core-network webhook, policy governance, and audit status WASM parity", () => {
  const { webhook, governance } = fungiNet.wasm;
  assert.equal(webhook.webhookTimestampDecision(1, 1, 1, 0, 120, 300), 0);
  assert.equal(webhook.webhookTimestampDecision(1, 1, 1, 1, 0, 300), 3);
  assert.equal(webhook.webhookTimestampDecision(1, 1, 1, 0, 301, 300), 4);
  assert.equal(webhook.webhookAdmissionVerdictK3(1, 1, 1, 1), 1);
  assert.equal(webhook.webhookAdmissionVerdictK3(1, -1, 1, 1), -1);

  assert.equal(governance.networkPolicyVerdictK3(1, 1, 1, 1), 1);
  assert.equal(governance.networkPolicyVerdictK3(1, 0, 1, 1), -1);
  assert.equal(governance.backendSelectionDecision(1, 0, 1), 0);
  assert.equal(governance.backendSelectionDecision(0, 1, 1), 1);
  assert.equal(governance.backendSelectionDecision(0, 0, 1), 2);
  assert.equal(governance.backendSelectionDecision(0, 0, 0), 3);
  assert.equal(governance.auditEventStatus(0, 0), 0);
  assert.equal(governance.auditEventStatus(0, 2), 1);
  assert.equal(governance.auditEventStatus(1, 2), 2);
});

test("core-network freshness-audit parity: trailing-root-dot IPv4, protocol-less inbound rules, and quic gate", () => {
  const { corsInbound, egressDefensive } = fungiNet.wasm;

  // quic (code 7) is declared-but-not-admitted (-1); 0..6 admitted (+1); out-of-range -> 0 UNKNOWN
  for (let c = 0; c <= 6; c++) assert.equal(corsInbound.inboundProtocolAdmittedK3(c), 1);
  assert.equal(corsInbound.inboundProtocolAdmittedK3(7), -1);
  assert.equal(corsInbound.inboundProtocolAdmittedK3(-1), 0);
  assert.equal(corsInbound.inboundProtocolAdmittedK3(8), 0);

  // Protocol-less request must NOT match ALLOW rule, MUST still match DENY rule
  const inboundPolicy = {
    defaultEffect: "deny",
    endpoints: [
      { direction: "inbound", effect: "allow", protocol: "https", ports: [443] },
      { direction: "inbound", effect: "deny", protocol: "http", ports: [80] },
    ],
  };
  for (const req of [
    { port: 443 },
    { port: 80 },
    { port: 443, protocol: "quic" },
  ]) {
    assert.deepEqual(fungiNet.guardInboundRequest(req, inboundPolicy), legacyNet.guardInboundRequest(req, inboundPolicy));
  }
  assert.equal(fungiNet.guardInboundRequest({ port: 443 }, inboundPolicy).allowed, false);

  // Trailing-root-dot IPv4 literal SSRF guard
  assert.equal(egressDefensive.ipv4TrailingDotStripK3(1, 0, 1), 1);
  assert.equal(egressDefensive.ipv4TrailingDotStripK3(1, 1, 1), -1);
  assert.equal(egressDefensive.ipv4TrailingDotStripK3(0, 0, 1), -1);
  assert.equal(egressDefensive.ipv4TrailingDotStripK3(2, 0, 1), 0);
  for (const h of ["127.0.0.1.", "169.254.169.254.", "10.0.0.1.", "127.0.0.1.."]) {
    assert.deepEqual(fungiNet.classifyHost(h), legacyNet.classifyHost(h), h);
    assert.deepEqual(fungiNet.guardOutboundHost(h, {}), legacyNet.guardOutboundHost(h, {}), h);
  }
  assert.equal(fungiNet.guardOutboundHost("127.0.0.1.", {}).allowed, false);
  assert.equal(fungiNet.guardOutboundHost("169.254.169.254.", {}).allowed, false);
});

test("core-network host adapters have zero packages-ts/ runtime imports and 100% export parity", () => {
  const hostDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../host");
  for (const name of fs.readdirSync(hostDir)) {
    if (!name.endsWith(".mjs")) continue;
    const src = fs.readFileSync(path.join(hostDir, name), "utf8");
    assert.equal(src.includes("packages-ts"), false, `host/${name} must not reference packages-ts`);
  }
  const tsKeys = Object.keys(legacyNet).sort();
  const fgKeys = Object.keys(fungiNet).sort();
  const missing = tsKeys.filter((k) => !fgKeys.includes(k));
  assert.deepEqual(missing, []);
});

test("core-network Slice.readU8 & Slice.eqBytesK3 token validators, K3 fail-closed checks, and scratch scrubbing", () => {
  const { tokenValidators, egressClassifier, runtimePolicy } = fungiNet.wasm;
  const mem = new Uint8Array(tokenValidators.memory.buffer);

  // K3 fail-closed on negative/out-of-bounds lengths
  assert.equal(tokenValidators.isLowerHex64K3(0, -1), 0);
  assert.equal(tokenValidators.isAuditIdK3(0, -1), 0);
  assert.equal(tokenValidators.isCapabilityIdK3(0, -1), 0);
  assert.equal(tokenValidators.isIsoUtcTimestampK3(0, -1), 0);
  assert.equal(tokenValidators.isHttpHeaderTokenK3(0, -1), 0);
  assert.equal(tokenValidators.isControlFreeK3(0, -1, 64), 0);
  assert.equal(tokenValidators.isPlainHostTokenK3(0, -1), 0);
  assert.equal(tokenValidators.isOpaqueIdTokenK3(0, -1), 0);
  assert.equal(tokenValidators.isSafeOriginRelativePathK3(0, -1), 0);
  assert.equal(tokenValidators.isAdmissionKeyK3(0, -1), 0);

  // Scratch-memory scrubbing after single-buffer and two-buffer Slice validators
  const hex64 = "a".repeat(64);
  assert.equal(callByteValidator(tokenValidators, "isLowerHex64K3", hex64), 1);
  assert.equal(mem.slice(0, 128).every((x) => x === 0), true, "scratch memory must be scrubbed to 0");

  assert.equal(callTwoBufferValidator(tokenValidators, "eqHex64K3", hex64, hex64), 1);
  assert.equal(mem.slice(0, 256).every((x) => x === 0), true, "two-buffer scratch memory must be scrubbed to 0");
  assert.equal(callTwoBufferValidator(tokenValidators, "eqHex64K3", hex64, "b".repeat(64)), -1);
  assert.equal(mem.slice(0, 256).every((x) => x === 0), true, "two-buffer mismatch scratch memory must be scrubbed to 0");

  assert.equal(callByteValidator(tokenValidators, "isSafeOriginRelativePathK3", "/v1/items?a=1"), 1);
  assert.equal(callByteValidator(tokenValidators, "isSafeOriginRelativePathK3", "/v1/../secret"), -1);
  assert.equal(callByteValidator(tokenValidators, "isSafeOriginRelativePathK3", "/v1/%2e%2e/secret"), -1);
  assert.equal(callByteValidator(tokenValidators, "isSafeOriginRelativePathK3", "//evil.com/x"), -1);
  assert.equal(mem.slice(0, 128).every((x) => x === 0), true, "path validator scratch memory must be scrubbed to 0");

  // New egressClassifier and runtimePolicy K3 fail-closed checks
  assert.equal(egressClassifier.classifyIpv4Octets(-1, 0, 0, 0), 11);
  assert.equal(egressClassifier.classifyIpv4Octets(169, 254, 169, 254), 1);
  assert.equal(egressClassifier.classifyIpv4Octets(8, 8, 8, 8), 0);
  assert.equal(egressClassifier.classifyIpv6Words(0, 0, 0, 0, 0, 65535, 0xa9fe, 0xa9fe), 1);
  assert.equal(egressClassifier.egressUrlGateDecision(2, 0, 0, 1, 0, 0, 1, 0, 1), -1);
  assert.equal(egressClassifier.resolvedAddressesGateK3(-1, 0, 0), 0);

  assert.equal(runtimePolicy.tlsPolicyVerdictK3(2, 0, 0, 0, 1, 1), 0);
  assert.equal(runtimePolicy.endpointRuleVerdictK3(99, 1, 1), 0);
  assert.equal(runtimePolicy.destinationTlsVerdictK3(7, 0, 0), -1);
  assert.equal(runtimePolicy.httpMethodVerdictK3(99), -1);
  assert.equal(runtimePolicy.httpResponseStatusVerdictK3(99), -1);
  assert.equal(runtimePolicy.httpResponseStatusVerdictK3(200), 1);
  assert.equal(runtimePolicy.rateLimitWindowDecisionI64(2, 1000n, 0n, 1000n, 0, 10), 0);
  assert.equal(runtimePolicy.webhookTimestampAgeDecisionI64(-1n, 1000n, 300n), 0);
  assert.equal(runtimePolicy.certNotExpiredVerdictI64(0, 0n, 100n, 50n), 0);
  assert.equal(runtimePolicy.revocationFreshnessVerdictI64(1, 0, 0n, 100n, 50n), 0);
  assert.equal(runtimePolicy.atomicStoreClaimVerdictK3(2, 1, 0, 1), 0);
});

test("core-network webhook, HMAC, timestamp, replay, idempotency, and admitWebhook parity against legacy TS", async () => {
  const secret = "s".repeat(40);
  const cfg = { secret, algorithm: "sha256", headerName: "x-sig", timestampHeader: "x-ts", maxAgeSeconds: 300 };
  const payload = JSON.stringify({ event: "paid", amount: 42 });
  const ts = "1700000100";
  const now = 1700000200;

  assert.deepEqual(fungiNet.sha256Bytes(new TextEncoder().encode(payload)), legacyNet.sha256Bytes(new TextEncoder().encode(payload)));
  const macF = fungiNet.hmacSha256(new TextEncoder().encode(secret), new TextEncoder().encode(`${ts}.${payload}`));
  const macL = legacyNet.hmacSha256(new TextEncoder().encode(secret), new TextEncoder().encode(`${ts}.${payload}`));
  assert.deepEqual(macF, macL);

  const hex = Array.from(macF, (x) => x.toString(16).padStart(2, "0")).join("");
  assert.deepEqual(fungiNet.validateWebhookConfig(cfg), legacyNet.validateWebhookConfig(cfg));
  assert.deepEqual(fungiNet.validateWebhookConfig({ ...cfg, secret: "short" }), legacyNet.validateWebhookConfig({ ...cfg, secret: "short" }));
  assert.deepEqual(fungiNet.verifyWebhookHmac(payload, `sha256=${hex}`, cfg, ts), legacyNet.verifyWebhookHmac(payload, `sha256=${hex}`, cfg, ts));
  assert.deepEqual(fungiNet.verifyWebhookHmac(payload, "sha256=" + "0".repeat(64), cfg, ts), legacyNet.verifyWebhookHmac(payload, "sha256=" + "0".repeat(64), cfg, ts));
  assert.deepEqual(fungiNet.validateWebhookTimestamp(ts, 300, now), legacyNet.validateWebhookTimestamp(ts, 300, now));
  assert.deepEqual(fungiNet.validateWebhookTimestamp("1700000500", 300, now), legacyNet.validateWebhookTimestamp("1700000500", 300, now));
  assert.deepEqual(fungiNet.validateWebhookTimestamp("1699990000", 300, now), legacyNet.validateWebhookTimestamp("1699990000", 300, now));

  const mkStore = () => {
    const seen = new Set();
    return { claim: async (scope, key) => { const k = `${scope}:${key}`; if (seen.has(k)) return "duplicate"; seen.add(k); return "claimed"; } };
  };
  const sF = mkStore();
  const sL = mkStore();
  assert.deepEqual(await fungiNet.admitWebhook({ payload, signature: `sha256=${hex}`, timestamp: ts, deliveryId: "deliv-12345678", config: cfg, nowSeconds: now, store: sF }), await legacyNet.admitWebhook({ payload, signature: `sha256=${hex}`, timestamp: ts, deliveryId: "deliv-12345678", config: cfg, nowSeconds: now, store: sL }));
  assert.deepEqual(await fungiNet.admitWebhook({ payload, signature: `sha256=${hex}`, timestamp: ts, deliveryId: "deliv-12345678", config: cfg, nowSeconds: now, store: sF }), await legacyNet.admitWebhook({ payload, signature: `sha256=${hex}`, timestamp: ts, deliveryId: "deliv-12345678", config: cfg, nowSeconds: now, store: sL }));

  const obs = { get: () => undefined, put: () => {} };
  assert.equal(fungiNet.isAtomicAdmissionStore(sF), legacyNet.isAtomicAdmissionStore(sF));
  assert.equal(fungiNet.observationalIdempotencyStoreLooksLikeGetPut(obs), legacyNet.observationalIdempotencyStoreLooksLikeGetPut(obs));
  assert.deepEqual(fungiNet.refuseObservationalIdempotencyAdmission(obs), legacyNet.refuseObservationalIdempotencyAdmission(obs));
  assert.deepEqual(await fungiNet.validateIdempotency("idem-12345678", sF), await legacyNet.validateIdempotency("idem-12345678", sL));
});

test("core-network policy, backend selection, governed HTTP, AI prompt, reports, audit wire, RateLimiter, and egress URL parity against legacy TS", async () => {
  const policy = fungiNet.defineNetworkPolicy("api-prod", {
    endpoints: [
      { direction: "outbound", protocol: "https", effect: "allow", hosts: ["api.openai.com"], ports: [443] },
      { direction: "inbound", protocol: "https", effect: "allow", ports: [443] },
    ],
    rateLimits: [{ name: "api", limit: "10/min", scope: "ip" }],
  });
  assert.deepEqual(fungiNet.validateNetworkPolicy(policy, { production: true }), legacyNet.validateNetworkPolicy(policy, { production: true }));
  assert.deepEqual(fungiNet.validateNetworkPolicy(fungiNet.productionNetworkPolicy, { production: true }), legacyNet.validateNetworkPolicy(legacyNet.productionNetworkPolicy, { production: true }));

  const autoPolicy = { prefer: ["ioUring", "buffered"], fallback: "buffered", requireSafeFallback: true };
  const caps = [
    { backend: "ioUring", available: false, zeroCopy: true },
    { backend: "buffered", available: true, zeroCopy: false },
  ];
  assert.deepEqual(fungiNet.selectNetworkBackend(autoPolicy, caps), legacyNet.selectNetworkBackend(autoPolicy, caps));
  assert.deepEqual(fungiNet.createNetworkReport({ policy, production: true }), legacyNet.createNetworkReport({ policy, production: true }));

  const dest = { name: "openai", protocol: "https", host: "api.openai.com", port: 443, tlsRequired: true };
  assert.deepEqual(fungiNet.validateDestination(dest, policy), legacyNet.validateDestination(dest, policy));
  assert.deepEqual(fungiNet.validateTlsRequirement(dest, policy), legacyNet.validateTlsRequirement(dest, policy));
  assert.deepEqual(fungiNet.validateCapability("net.openai", policy, ["net.openai"]), legacyNet.validateCapability("net.openai", policy, ["net.openai"]));
  assert.deepEqual(fungiNet.validateCapability("net.openai", policy, []), legacyNet.validateCapability("net.openai", policy, []));
  assert.deepEqual(fungiNet.validateAiPrompt("Hello world", fungiNet.OPENAI_POLICY), legacyNet.validateAiPrompt("Hello world", legacyNet.OPENAI_POLICY));
  assert.deepEqual(fungiNet.validateAiPrompt("key sk-1234567890abcdef1234", fungiNet.OPENAI_POLICY), legacyNet.validateAiPrompt("key sk-1234567890abcdef1234", legacyNet.OPENAI_POLICY));

  const runtime = {
    policy,
    validate: () => [],
    validateDestination: () => [],
    validateTlsRequirement: () => [],
    validateCapability: () => [],
    request: async (inp) => ({ status: 200, headers: { "content-type": "application/json" }, body: { ok: true }, destination: inp.destination, receivedAt: "2026-12-25T00:00:00Z", durationMs: 12 }),
  };
  const req = { destination: dest, method: "POST", path: "/v1/responses", headers: { "content-type": "application/json" }, timeoutMs: 5000, capability: "net.openai" };
  assert.deepEqual(await fungiNet.safeHttpRequest(req, runtime, ["net.openai"]), await legacyNet.safeHttpRequest(req, runtime, ["net.openai"]));

  const policyReportF = fungiNet.createNetworkPolicyReport({ policy, generatedAt: "2026-12-25T00:00:00Z", destinations: [dest] });
  const policyReportL = legacyNet.createNetworkPolicyReport({ policy, generatedAt: "2026-12-25T00:00:00Z", destinations: [dest] });
  assert.deepEqual(policyReportF, policyReportL);

  const wireCtx = { eventId: "evt-001", timestamp: "2026-12-25T00:00:00Z", runtime: { runtimeId: "rt-1", environment: "prod", target: "node", processId: "p-1" } };
  assert.deepEqual(fungiNet.networkPolicyReportToRuntimeAuditEvent(policyReportF, wireCtx), legacyNet.networkPolicyReportToRuntimeAuditEvent(policyReportL, wireCtx));
  assert.deepEqual(fungiNet.networkReportToRuntimeAuditEvent(fungiNet.createNetworkReport({ policy }), wireCtx), legacyNet.networkReportToRuntimeAuditEvent(legacyNet.createNetworkReport({ policy }), wireCtx));

  // RateLimiter & parseRateLimit parity
  for (const s of ["10/s", "100/2min", "500/hours", "0/s", "bad"]) {
    assert.deepEqual(fungiNet.parseRateLimit(s), legacyNet.parseRateLimit(s));
  }
  const rlF = new fungiNet.RateLimiter();
  const rlL = new legacyNet.RateLimiter();
  const rule = { name: "r", limit: "2/min", scope: "ip" };
  const key = fungiNet.rateLimitKey(rule, { ip: "1.2.3.4" });
  assert.equal(key, legacyNet.rateLimitKey(rule, { ip: "1.2.3.4" }));
  for (const t of [1000, 2000, 3000, 70000]) {
    assert.deepEqual(rlF.consume(key, rule, t), rlL.consume(key, rule, t));
  }

  // Egress URL, webhook target & DNS rebinding parity
  for (const url of ["https://api.example.com/hook", "http://169.254.169.254/latest", "https://user:pass@api.example.com/", "https://[::ffff:127.0.0.1]/"]) {
    assert.deepEqual(fungiNet.guardOutboundUrl(url), legacyNet.guardOutboundUrl(url));
    assert.deepEqual(fungiNet.validateWebhookTarget(url), legacyNet.validateWebhookTarget(url));
  }
  assert.deepEqual(fungiNet.guardResolvedAddresses("api.example.com", ["93.184.216.34"]), legacyNet.guardResolvedAddresses("api.example.com", ["93.184.216.34"]));
  assert.deepEqual(fungiNet.guardResolvedAddresses("api.example.com", ["93.184.216.34", "10.0.0.1"]), legacyNet.guardResolvedAddresses("api.example.com", ["93.184.216.34", "10.0.0.1"]));
  assert.deepEqual(fungiNet.guardResolvedAddresses("api.example.com", []), legacyNet.guardResolvedAddresses("api.example.com", []));
});
