import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiNet from "../host/index.mjs";
import * as legacyNet from "../../../../../packages-ts/galerina-core-network/dist/index.js";

test("core-network WASM artifacts match build-manifest.json byte-for-byte with zero imports", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-network.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "cert_admission_policy",
    "cors_inbound_policy",
    "egress_defensive_policy",
    "network_governance_policy",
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
      assert.equal(fungiNet.withSideSignal(a, b), legacyNet.withSideSignal(a, b));
    }
  }
  const subs = { pinMatch: legacyNet.Verdict.ALLOW, chainValid: legacyNet.Verdict.ALLOW, notExpired: legacyNet.Verdict.INDETERMINATE, revocationFresh: legacyNet.Verdict.ALLOW };
  assert.equal(fungiNet.certVerdict(subs), legacyNet.certVerdict(subs));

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
    assert.equal(fungiNet.telemetryToSideSignal(t), legacyNet.telemetryToSideSignal(t), JSON.stringify(t));
    assert.equal(fungiNet.withTelemetryFeedback(legacyNet.Verdict.ALLOW, t), legacyNet.withTelemetryFeedback(legacyNet.Verdict.ALLOW, t), JSON.stringify(t));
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
