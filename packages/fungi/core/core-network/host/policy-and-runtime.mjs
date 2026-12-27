// policy-and-runtime.mjs — NetworkPolicy validation, backend selection, governed HTTP runtime,
// AI prompt gate, NetworkPolicyReport, and galerina.runtime.audit.v1 wire.

import { wasm, b, isSafeI32, isRecord, callByteValidator } from "./_k3.mjs";
import { guardOutboundHost } from "./egress-guard.mjs";

// ── Diagnostic codes ─────────────────────────────────────────────────────────────────────────────

export const FUNGI_NETWORK_CODES = Object.freeze({
  UNDECLARED_DESTINATION: "FUNGI-NETWORK-001",
  CAPABILITY_MISSING: "FUNGI-NETWORK-002",
  INSECURE_TRANSPORT: "FUNGI-NETWORK-003",
  RAW_SOCKET_DENIED: "FUNGI-NETWORK-004",
  DESTINATION_NOT_ALLOWLISTED: "FUNGI-NETWORK-005",
  SECRET_FLOW: "FUNGI-NETWORK-006",
  AI_PROVIDER_NOT_APPROVED: "FUNGI-NETWORK-007",
  RUNTIME_POLICY_UNAVAILABLE: "FUNGI-NETWORK-008",
});

export const FUNGI_NETWORK_CODE_LIST = Object.freeze(Object.values(FUNGI_NETWORK_CODES));

// ── Policies & defaults ──────────────────────────────────────────────────────────────────────────

export const OPENAI_POLICY = Object.freeze({
  provider: "openai",
  allowedEndpoints: Object.freeze(["api.openai.com"]),
  requireApiKeyCapability: "OpenAiApiKey",
  dataCategories: Object.freeze([]),
  auditRequired: true,
  allowSecretsInPrompt: false,
  allowPii: false,
  allowedRegions: Object.freeze(["eu-west"]),
  maxPromptBytes: 1024 * 1024,
  requireRedaction: true,
});

export const DEFAULT_TLS_POLICY = {
  requireTls: true,
  minVersion: "TLS1.3",
  verifyCertificates: true,
  verifyHostnames: true,
  denySelfSignedInProduction: true,
  allowPlaintextFallback: false,
  allowDowngrade: false,
};

export const DEFAULT_NETWORK_PRIVACY_POLICY = {
  minimiseMetadata: true,
  denyQueryStringSecrets: true,
  redactSensitiveHeaders: true,
  denySensitiveDataInUrls: true,
};

const PRODUCTION_SSRF_DENY_HOSTS = Object.freeze([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.azure.internal",
]);

export const productionNetworkPolicy = Object.freeze({
  name: "production",
  defaultEffect: "deny",
  tls: Object.freeze({ ...DEFAULT_TLS_POLICY }),
  endpoints: Object.freeze([
    Object.freeze({
      direction: "outbound",
      protocol: "https",
      effect: "deny",
      hosts: PRODUCTION_SSRF_DENY_HOSTS,
      reason: "SSRF and metadata destinations are never admitted by production policy.",
    }),
  ]),
  rateLimits: Object.freeze([]),
  privacy: Object.freeze({ ...DEFAULT_NETWORK_PRIVACY_POLICY }),
  denyRawSockets: true,
  requireTimeouts: true,
  requireBackpressure: true,
  egress: Object.freeze({
    allowedSchemes: Object.freeze(["https"]),
    allowedPorts: Object.freeze([443]),
    allowNonPublicHosts: false,
    allowMetadataEndpoint: false,
    allowUrlCredentials: false,
    requireTls: true,
    allowLoopback: false,
  }),
});

const PROTOCOL_TO_CODE = Object.freeze({
  https: 0,
  http: 1,
  tls: 2,
  tcp: 3,
  udp: 4,
  websocket: 5,
  rawSocket: 6,
  quic: 7,
});

const METHOD_TO_CODE = Object.freeze({
  GET: 0,
  POST: 1,
  PUT: 2,
  PATCH: 3,
  DELETE: 4,
});

function createNetworkDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

function validateTlsPolicy(tls, options) {
  const diagnostics = [];
  const verdict = wasm.runtimePolicy.tlsPolicyVerdictK3(
    b(tls.requireTls === true),
    b(tls.allowPlaintextFallback === true),
    b(tls.allowDowngrade === true),
    b(options.production === true),
    b(tls.verifyCertificates === true),
    b(tls.verifyHostnames === true),
  );
  if (verdict === 1) return diagnostics;
  if (!tls.requireTls || tls.allowPlaintextFallback) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_TLS_REQUIRED",
      "error",
      "Network policy must require TLS and deny plaintext fallback.",
      "tls",
    ));
  }
  if (tls.allowDowngrade) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_TLS_DOWNGRADE_DENIED",
      "error",
      "TLS downgrade must not be allowed.",
      "tls.allowDowngrade",
    ));
  }
  if (options.production === true && (!tls.verifyCertificates || !tls.verifyHostnames)) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_PRODUCTION_CERTIFICATE_VALIDATION_REQUIRED",
      "error",
      "Production network policy must verify certificates and hostnames.",
      "tls",
    ));
  }
  return diagnostics;
}

function validateEndpointRule(endpoint, index, policy) {
  const diagnostics = [];
  const path = `endpoints.${index}`;
  const protoCode = PROTOCOL_TO_CODE[endpoint.protocol] ?? -1;
  const ruleVerdict = wasm.runtimePolicy.endpointRuleVerdictK3(
    protoCode,
    b(endpoint.effect === "allow"),
    b(policy.denyRawSockets === true),
  );

  if (ruleVerdict !== 1) {
    if (endpoint.protocol === "http" && endpoint.effect === "allow") {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_PLAINTEXT_HTTP_ALLOWED",
        "error",
        "Plaintext HTTP endpoints are denied unless explicitly relaxed.",
        `${path}.protocol`,
      ));
    }
    if (endpoint.protocol === "rawSocket" && endpoint.effect === "allow" && policy.denyRawSockets) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_RAW_SOCKET_DENIED",
        "error",
        "Raw sockets require an explicit package-level exception.",
        `${path}.protocol`,
      ));
    }
    if (endpoint.protocol === "quic" && endpoint.effect === "allow") {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_QUIC_NOT_ADMITTED",
        "error",
        "QUIC endpoints are not admitted until a QUIC transport with verified TLS 1.3 is attested.",
        `${path}.protocol`,
      ));
    }
  }

  for (const [portIndex, port] of (endpoint.ports ?? []).entries()) {
    if (!isSafeI32(port) || wasm.corsInbound.portVerdictK3(port) !== 1) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_PORT_INVALID",
        "error",
        "Network ports must be integers from 1 to 65535.",
        `${path}.ports.${portIndex}`,
      ));
    }
  }

  for (const [hostIndex, host] of (endpoint.hosts ?? []).entries()) {
    const trimmed = typeof host === "string" ? host.trim() : "";
    if (trimmed.length === 0 || callByteValidator(wasm.tokenValidators, "isEndpointHostTokenK3", host) !== 1) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_HOST_INVALID",
        "error",
        "Network hosts must be host names, not URLs or empty values.",
        `${path}.hosts.${hostIndex}`,
      ));
    }
  }

  return diagnostics;
}

function validateEgressPolicy(egress, options) {
  const diagnostics = [];
  if (egress.allowMetadataEndpoint === true) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_EGRESS_METADATA_ALLOWED",
      "error",
      "Egress policy allows the cloud metadata endpoint — a prime SSRF target; remove allowMetadataEndpoint.",
      "egress.allowMetadataEndpoint",
    ));
  }
  if (egress.allowUrlCredentials === true) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_EGRESS_URL_CREDENTIALS_ALLOWED",
      "warning",
      "Egress policy permits embedded URL credentials (userinfo) — a parser-confusion SSRF vector.",
      "egress.allowUrlCredentials",
    ));
  }
  if (egress.allowNonPublicHosts === true) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_EGRESS_NONPUBLIC_ALLOWED",
      options.production === true ? "error" : "warning",
      "Egress policy allows non-public (private/loopback/link-local) hosts; prefer an explicit allowedHosts list.",
      "egress.allowNonPublicHosts",
    ));
  }
  if ((egress.allowedSchemes ?? []).some((s) => s.toLowerCase().replace(/:$/, "") === "http")) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_EGRESS_PLAINTEXT_SCHEME",
      options.production === true ? "error" : "warning",
      "Egress policy permits plaintext http; require https for outbound calls.",
      "egress.allowedSchemes",
    ));
  }
  return diagnostics;
}

export function defineNetworkPolicy(name, input = {}) {
  return {
    name,
    defaultEffect: input.defaultEffect ?? "deny",
    tls: input.tls ?? DEFAULT_TLS_POLICY,
    endpoints: input.endpoints ?? [],
    rateLimits: input.rateLimits ?? [],
    privacy: input.privacy ?? DEFAULT_NETWORK_PRIVACY_POLICY,
    denyRawSockets: input.denyRawSockets ?? true,
    requireTimeouts: input.requireTimeouts ?? true,
    requireBackpressure: input.requireBackpressure ?? true,
    ...(input.egress !== undefined ? { egress: input.egress } : {}),
    ...(input.default !== undefined ? { default: input.default } : {}),
    ...(input.allowPlainHttp !== undefined ? { allowPlainHttp: input.allowPlainHttp } : {}),
    ...(input.aiProviders !== undefined ? { aiProviders: input.aiProviders } : {}),
    ...(input.requireRateLimits !== undefined ? { requireRateLimits: input.requireRateLimits } : {}),
  };
}

export function validateNetworkPolicy(policy, options = {}) {
  const diagnostics = [];
  if (policy.name.trim().length === 0) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_POLICY_NAME_REQUIRED",
      "error",
      "Network policy requires a name.",
      "name",
    ));
  }
  if (policy.defaultEffect === "allow") {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_DEFAULT_ALLOW",
      "error",
      "Network policy must deny by default.",
      "defaultEffect",
    ));
  }
  diagnostics.push(...validateTlsPolicy(policy.tls, options));
  diagnostics.push(...validatePolicyUpgradeFields(policy));
  policy.endpoints.forEach((endpoint, index) => {
    diagnostics.push(...validateEndpointRule(endpoint, index, policy));
  });
  policy.rateLimits.forEach((rateLimit, index) => {
    if (rateLimit.name.trim().length === 0 || rateLimit.limit.trim().length === 0) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_RATE_LIMIT_INVALID",
        "error",
        "Rate limits must declare a name and limit.",
        `rateLimits.${index}`,
      ));
    }
  });
  if (!policy.requireTimeouts) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_TIMEOUT_REQUIRED",
      "warning",
      "Network policy should require timeouts for I/O.",
      "requireTimeouts",
    ));
  }
  if (!policy.requireBackpressure) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_BACKPRESSURE_REQUIRED",
      "warning",
      "Network streams should require bounded backpressure.",
      "requireBackpressure",
    ));
  }
  if (policy.egress !== undefined) {
    diagnostics.push(...validateEgressPolicy(policy.egress, options));
  }
  return diagnostics;
}

function isApprovedAiHostName(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed !== value) return false;
  return callByteValidator(wasm.tokenValidators, "isApprovedAiHostTokenK3", value) === 1;
}

function validatePolicyUpgradeFields(policy) {
  const diagnostics = [];
  const defaultVerdict = wasm.governance.defaultAliasVerdictK3(
    b(policy.default !== undefined),
    b(policy.default === policy.defaultEffect),
    b(policy.default === "deny"),
  );
  if (defaultVerdict !== 1) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_DEFAULT_ALLOW",
      "error",
      "Network policy default must be deny and must match defaultEffect.",
      "default",
    ));
  }

  const plainHttpVerdict = wasm.governance.plainHttpUpgradeVerdictK3(
    b(policy.allowPlainHttp !== undefined),
    b(policy.allowPlainHttp !== false),
  );
  if (plainHttpVerdict !== 1) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_PLAINTEXT_HTTP_ALLOWED",
      "error",
      "Plaintext HTTP must not be allowed in core network policy.",
      "allowPlainHttp",
    ));
  }

  if (policy.aiProviders !== undefined) {
    if (!Array.isArray(policy.aiProviders)) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_AI_PROVIDER_INVALID",
        "error",
        "aiProviders must be a list of AI provider policies.",
        "aiProviders",
      ));
    } else {
      const seen = new Set();
      const httpsAllowHosts = new Set(
        policy.endpoints
          .filter((e) => e.direction === "outbound" && e.protocol === "https" && e.effect === "allow")
          .flatMap((e) => e.hosts ?? [])
          .filter((h) => h !== "*")
          .map((h) => h.trim().toLowerCase()),
      );
      policy.aiProviders.forEach((provider, index) => {
        const path = `aiProviders.${index}`;
        const providerIsObj = isRecord(provider);
        const nameValidUnique =
          providerIsObj &&
          typeof provider.provider === "string" &&
          provider.provider.trim().length > 0 &&
          !seen.has(provider.provider);
        const hasApiKeyCap =
          providerIsObj &&
          typeof provider.requireApiKeyCapability === "string" &&
          provider.requireApiKeyCapability.trim().length > 0;
        const endpointsValid =
          providerIsObj &&
          Array.isArray(provider.allowedEndpoints) &&
          provider.allowedEndpoints.length > 0 &&
          provider.allowedEndpoints.every(isApprovedAiHostName);

        const govVerdict = wasm.governance.aiProviderGovernanceVerdictK3(
          b(nameValidUnique),
          b(hasApiKeyCap),
          b(providerIsObj && provider.auditRequired === true),
          b(!(providerIsObj && provider.allowSecretsInPrompt === false)),
          b(!(providerIsObj && provider.allowPii === false)),
          b(providerIsObj && provider.requireRedaction === true),
          b(endpointsValid),
        );
        if (govVerdict !== 1) {
          diagnostics.push(createNetworkDiagnostic(
            "Galerina_NETWORK_AI_PROVIDER_INVALID",
            "error",
            "AI providers need a unique name, an API-key capability, required audit, no secrets or PII in prompts, required redaction and exact endpoint hosts.",
            path,
          ));
          return;
        }
        seen.add(provider.provider);
        const allCovered = provider.allowedEndpoints.every((host) => httpsAllowHosts.has(host.trim().toLowerCase()));
        const declaredVerdict = wasm.governance.aiProviderEndpointsDeclaredVerdictK3(b(allCovered));
        if (declaredVerdict !== 1) {
          diagnostics.push(createNetworkDiagnostic(
            "Galerina_NETWORK_AI_PROVIDER_ENDPOINT_UNDECLARED",
            "error",
            "Every AI provider endpoint must be covered by an outbound https allow rule.",
            `${path}.allowedEndpoints`,
          ));
        }
      });
    }
  }

  const inboundAllows = policy.endpoints.some((e) => e.direction === "inbound" && e.effect === "allow");
  const flagVerdict = wasm.governance.requireRateLimitsFlagVerdictK3(
    b(policy.requireRateLimits !== undefined),
    b(policy.requireRateLimits !== false),
  );
  if (flagVerdict !== 1) {
    diagnostics.push(createNetworkDiagnostic(
      "Galerina_NETWORK_RATE_LIMIT_REQUIRED",
      "warning",
      "Network policy should require rate limits for inbound traffic.",
      "requireRateLimits",
    ));
  } else {
    const covVerdict = wasm.governance.inboundRateLimitsCoverageVerdictK3(
      b(inboundAllows),
      b(policy.rateLimits.length > 0),
    );
    if (covVerdict !== 1) {
      diagnostics.push(createNetworkDiagnostic(
        "Galerina_NETWORK_RATE_LIMIT_REQUIRED",
        "warning",
        "Inbound allow rules should carry at least one rate limit.",
        "rateLimits",
      ));
    }
  }
  return diagnostics;
}

function isUnsafeNetworkBackend(capability) {
  return (
    capability.requiresElevatedPrivileges === true ||
    capability.backend === "dpdk" ||
    capability.backend === "xdp"
  );
}

export function selectNetworkBackend(policy, capabilities) {
  for (const backend of policy.prefer) {
    const capability = capabilities.find((item) => item.backend === backend);
    const preferredSafe = capability?.available === true && !isUnsafeNetworkBackend(capability);
    if (preferredSafe && wasm.governance.backendSelectionDecision(1, 0, b(policy.requireSafeFallback)) === 0) {
      return {
        selected: backend,
        fallback: backend !== policy.prefer[0],
        satisfied: true,
        reason: "Selected the first available safe network backend.",
        warnings: [],
      };
    }
  }

  const fallbackCapability = capabilities.find((item) => item.backend === policy.fallback);
  const fallbackSafe = fallbackCapability?.available === true && !isUnsafeNetworkBackend(fallbackCapability);
  const decision = wasm.governance.backendSelectionDecision(0, b(fallbackSafe), b(policy.requireSafeFallback));
  const satisfied = decision === 1 || decision === 3;

  return {
    selected: policy.fallback,
    fallback: true,
    satisfied,
    reason: fallbackSafe
      ? "Preferred network backends were unavailable; selected safe fallback."
      : "Preferred network backends were unavailable and fallback could not be proven safe.",
    warnings: fallbackSafe
      ? ["Network backend fallback was used."]
      : ["No safe network backend fallback is available."],
  };
}

function uniqueNumbers(values) {
  return [...new Set(values)].sort((left, right) => left - right);
}

function uniqueStrings(values) {
  return [...new Set(values)].sort();
}

export function createNetworkReport(input) {
  const diagnostics = validateNetworkPolicy(input.policy, {
    production: input.production ?? false,
  });

  return {
    policy: input.policy,
    ...(input.backendSelection === undefined ? {} : { backendSelection: input.backendSelection }),
    diagnostics,
    warnings: diagnostics.filter((d) => d.severity === "warning").map((d) => d.message),
    plaintextAllowed: input.policy.endpoints.some((e) => e.effect === "allow" && e.protocol === "http"),
    rawSocketsAllowed: input.policy.endpoints.some((e) => e.effect === "allow" && e.protocol === "rawSocket"),
    inboundPorts: uniqueNumbers(input.policy.endpoints.filter((e) => e.direction === "inbound").flatMap((e) => e.ports ?? [])),
    outboundHosts: uniqueStrings(input.policy.endpoints.filter((e) => e.direction === "outbound").flatMap((e) => e.hosts ?? [])),
  };
}

// ── Governed network runtime ─────────────────────────────────────────────────────────────────────

export const SAFE_HTTP_MAX_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_PROMPT_BYTES = 1024 * 1024;
const APPROVED_AI_PROVIDER_IDS = new Set(["openai"]);
const TLS_PROTOCOLS = new Set(["https", "tls"]);
const SECRET_HEADERS = new Set(["authorization", "proxy-authorization", "cookie", "x-api-key", "api-key", "x-auth-token"]);
const SECRET_QUERY = /[?&](?:access_token|token|api_key|apikey|key|secret|password|signature|sig)=/i;

function runtimeDiag(code, message, path) {
  return Object.freeze({ code, severity: "error", message, path });
}

const normaliseHost = (host) => host.trim().toLowerCase().replace(/\.$/, "");

function wellFormedDestination(destination) {
  if (!isRecord(destination)) return false;
  const { name, protocol, host, port, tlsRequired } = destination;
  if (typeof name !== "string" || name.trim().length === 0) return false;
  if (typeof protocol !== "string" || PROTOCOL_TO_CODE[protocol] === undefined) return false;
  if (typeof host !== "string" || host.trim().length === 0 || callByteValidator(wasm.tokenValidators, "isPlainHostTokenK3", host) !== 1) {
    return false;
  }
  if (port !== undefined && (!isSafeI32(port) || wasm.corsInbound.portVerdictK3(port) !== 1)) return false;
  return typeof tlsRequired === "boolean";
}

export function validateDestination(destination, policy) {
  if (!isRecord(policy) || !Array.isArray(policy.endpoints)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Network policy is unavailable or malformed.", "policy")];
  }
  if (!wellFormedDestination(destination)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.UNDECLARED_DESTINATION, "Destination must declare a name, a known protocol, a plain host, an optional port 1-65535 and tlsRequired.", "destination")];
  }
  const out = [];
  const host = normaliseHost(destination.host);
  if (destination.protocol === "rawSocket" && policy.denyRawSockets !== false) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.RAW_SOCKET_DENIED, "Raw sockets are denied by policy.", "destination.protocol"));
  }
  const egress = guardOutboundHost(host, policy.egress ?? {});
  if (!egress.allowed) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.DESTINATION_NOT_ALLOWLISTED, "Destination host is an SSRF target and is denied.", "destination.host"));
  }
  const matches = policy.endpoints.filter((rule) =>
    rule.direction === "outbound" &&
    rule.protocol === destination.protocol &&
    (rule.hosts ?? []).some((h) => h !== "*" && normaliseHost(h) === host) &&
    (rule.ports === undefined || rule.ports.length === 0 || (destination.port !== undefined && rule.ports.includes(destination.port))),
  );
  if (matches.some((rule) => rule.effect === "deny")) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.DESTINATION_NOT_ALLOWLISTED, "Destination matches a deny rule.", "destination"));
  } else if (!matches.some((rule) => rule.effect === "allow")) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.UNDECLARED_DESTINATION, "Destination is not declared by an outbound allow rule.", "destination"));
  }
  return out;
}

export function validateTlsRequirement(destination, policy) {
  if (!isRecord(policy) || !isRecord(policy.tls)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Network TLS policy is unavailable or malformed.", "policy.tls")];
  }
  if (!wellFormedDestination(destination)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.INSECURE_TRANSPORT, "Destination is malformed; transport security cannot be established.", "destination")];
  }
  const policyRequires = policy.tls.requireTls !== false;
  const protoCode = PROTOCOL_TO_CODE[destination.protocol] ?? -1;
  const verdict = wasm.runtimePolicy.destinationTlsVerdictK3(protoCode, b(policyRequires), b(destination.tlsRequired === true));
  if (verdict === 1) return [];
  if (destination.protocol === "quic") {
    return [runtimeDiag(FUNGI_NETWORK_CODES.INSECURE_TRANSPORT, "QUIC is not admitted until a QUIC transport with verified TLS 1.3 is attested.", "destination.protocol")];
  }
  const out = [];
  if ((policyRequires || destination.tlsRequired) && !TLS_PROTOCOLS.has(destination.protocol)) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.INSECURE_TRANSPORT, "Plaintext transport is denied; use https or tls.", "destination.protocol"));
  }
  if (policyRequires && destination.tlsRequired !== true) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.INSECURE_TRANSPORT, "Destination must declare tlsRequired under a TLS-requiring policy.", "destination.tlsRequired"));
  }
  return out;
}

export function validateCapability(capability, policy, granted = []) {
  if (!isRecord(policy)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Network policy is unavailable or malformed.", "policy")];
  }
  if (typeof capability !== "string" || callByteValidator(wasm.tokenValidators, "isCapabilityIdK3", capability) !== 1) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.CAPABILITY_MISSING, "Capability must be a declared identifier.", "capability")];
  }
  if (!Array.isArray(granted) || !granted.includes(capability)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.CAPABILITY_MISSING, "Capability is not granted for this network operation.", "capability")];
  }
  return [];
}

function validateRequestShape(input, policy) {
  const out = [];
  const methodCode = METHOD_TO_CODE[input.method] ?? -1;
  if (wasm.runtimePolicy.httpMethodVerdictK3(methodCode) !== 1) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Method must be GET, POST, PUT, PATCH or DELETE.", "method"));
  }
  if (typeof input.path !== "string" || callByteValidator(wasm.tokenValidators, "isSafeOriginRelativePathK3", input.path) !== 1) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Path must be an origin-relative path starting with a single '/', with no dot segments or encoded dots/slashes.", "path"));
  } else if (policy.privacy?.denyQueryStringSecrets !== false && SECRET_QUERY.test(input.path)) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.SECRET_FLOW, "Secrets must not travel in the query string.", "path"));
  }
  if (!isSafeI32(input.timeoutMs) || wasm.governance.safeHttpTimeoutVerdictK3(input.timeoutMs) !== 1) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, `timeoutMs must be an integer 1..${SAFE_HTTP_MAX_TIMEOUT_MS}.`, "timeoutMs"));
  }
  if (input.headers !== undefined) {
    if (!isRecord(input.headers)) {
      out.push(runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Headers must be a string record.", "headers"));
    } else {
      for (const [name, value] of Object.entries(input.headers)) {
        const nameOk = callByteValidator(wasm.tokenValidators, "isHttpHeaderTokenK3", name) === 1;
        const valOk = typeof value === "string" && callByteValidator(wasm.tokenValidators, "isControlFreeK3", value, 65536) === 1;
        if (!nameOk || !valOk) {
          out.push(runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Header names must be tokens and values must carry no control characters.", "headers"));
        } else if (name.toLowerCase() === "host" && normaliseHost(value.replace(/:\d{1,5}$/, "")) !== normaliseHost(input.destination.host)) {
          out.push(runtimeDiag(FUNGI_NETWORK_CODES.DESTINATION_NOT_ALLOWLISTED, "A Host header must name the validated destination host.", "headers.host"));
        } else if (SECRET_HEADERS.has(name.toLowerCase()) && !TLS_PROTOCOLS.has(input.destination.protocol)) {
          out.push(runtimeDiag(FUNGI_NETWORK_CODES.SECRET_FLOW, "Credential headers are only sent over TLS.", `headers.${name.toLowerCase()}`));
        }
      }
    }
  }
  return out;
}

const runtimeUsable = (runtime) =>
  isRecord(runtime) &&
  isRecord(runtime.policy) &&
  ["validate", "validateDestination", "validateTlsRequirement", "validateCapability", "request"].every((k) => typeof runtime[k] === "function");

export class NetworkAdmissionError extends Error {
  constructor(diagnostics) {
    super(`Network request refused: ${[...new Set(diagnostics.map((d) => d.code))].join(", ")}`);
    this.name = "NetworkAdmissionError";
    this.diagnostics = Object.freeze([...diagnostics]);
  }
}

function runtimeDiagnostics(call, path) {
  try {
    const result = call();
    if (!Array.isArray(result)) {
      return [runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Runtime validator returned no diagnostic list.", path)];
    }
    return result.filter((d) => isRecord(d) && d.severity === "error");
  } catch {
    return [runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Runtime validator threw.", path)];
  }
}

export async function safeHttpRequest(input, runtime, granted = []) {
  if (!runtimeUsable(runtime)) {
    throw new NetworkAdmissionError([runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Governed network runtime is unavailable or incomplete.", "runtime")]);
  }
  if (!isRecord(input)) {
    throw new NetworkAdmissionError([runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Request input must be a plain record.", "input")]);
  }
  const policy = runtime.policy;
  const destination = input.destination;
  const diagnostics = [
    ...validateDestination(destination, policy),
    ...validateTlsRequirement(destination, policy),
    ...validateCapability(input.capability, policy, granted),
  ];
  if (wellFormedDestination(destination)) diagnostics.push(...validateRequestShape(input, policy));
  diagnostics.push(
    ...runtimeDiagnostics(() => runtime.validate(destination), "runtime.validate"),
    ...runtimeDiagnostics(() => runtime.validateDestination(destination), "runtime.validateDestination"),
    ...runtimeDiagnostics(() => runtime.validateTlsRequirement(destination), "runtime.validateTlsRequirement"),
    ...runtimeDiagnostics(() => runtime.validateCapability(input.capability), "runtime.validateCapability"),
  );
  if (diagnostics.length > 0) throw new NetworkAdmissionError(diagnostics);
  const response = await runtime.request(input);
  const statusOk = isRecord(response) && isSafeI32(response.status) && wasm.runtimePolicy.httpResponseStatusVerdictK3(response.status) === 1;
  const okResponse =
    statusOk &&
    isRecord(response.headers) &&
    Object.values(response.headers).every((v) => typeof v === "string") &&
    response.destination === destination &&
    typeof response.receivedAt === "string" &&
    typeof response.durationMs === "number" &&
    Number.isFinite(response.durationMs) &&
    response.durationMs >= 0;
  if (!okResponse) {
    throw new NetworkAdmissionError([runtimeDiag(FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE, "Runtime returned a malformed response or a different destination.", "response")]);
  }
  return response;
}

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s{1,8}[A-Za-z0-9._~+/-]{16}/,
  /\beyJ[A-Za-z0-9_-]{8,4096}\.[A-Za-z0-9_-]{8}/,
];
const EMAIL_WINDOW = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}/;
const PHONE = /\+?\d[\d ().-]{8,24}\d/;

const looksLikePii = (text) => EMAIL_WINDOW.test(text) || PHONE.test(text);

const utf8ByteLengthUpTo = (text, maximum) => {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const first = text.charCodeAt(i);
    if (first <= 0x7f) bytes += 1;
    else if (first <= 0x7ff) bytes += 2;
    else if (first >= 0xd800 && first <= 0xdbff && i + 1 < text.length) {
      const second = text.charCodeAt(i + 1);
      if (second >= 0xdc00 && second <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
    if (bytes > maximum) return undefined;
  }
  return bytes;
};

export function validateAiPrompt(prompt, policy) {
  if (!isRecord(policy) || typeof policy.provider !== "string" || !APPROVED_AI_PROVIDER_IDS.has(policy.provider)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.AI_PROVIDER_NOT_APPROVED, "AI provider policy is missing or not approved.", "policy")];
  }
  if (typeof prompt !== "string") {
    return [runtimeDiag(FUNGI_NETWORK_CODES.AI_PROVIDER_NOT_APPROVED, "Prompt must be text.", "prompt")];
  }
  const out = [];
  const configuredCap = policy.maxPromptBytes;
  if (configuredCap !== undefined && (!isSafeI32(configuredCap) || configuredCap < 1 || configuredCap > DEFAULT_MAX_PROMPT_BYTES)) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.AI_PROVIDER_NOT_APPROVED, "Prompt size policy is invalid.", "policy.maxPromptBytes")];
  }
  const cap = configuredCap ?? DEFAULT_MAX_PROMPT_BYTES;
  const promptBytes = utf8ByteLengthUpTo(prompt, cap);
  if (promptBytes === undefined || wasm.governance.aiPromptLenVerdictK3(promptBytes, cap) !== 1) {
    return [runtimeDiag(FUNGI_NETWORK_CODES.AI_PROVIDER_NOT_APPROVED, "Prompt exceeds the provider's size policy.", "prompt")];
  }
  if (policy.allowSecretsInPrompt !== true && SECRET_PATTERNS.some((re) => re.test(prompt))) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.SECRET_FLOW, "Prompt appears to contain a secret.", "prompt"));
  }
  if (policy.allowPii !== true && looksLikePii(prompt)) {
    out.push(runtimeDiag(FUNGI_NETWORK_CODES.SECRET_FLOW, "Prompt appears to contain personal data.", "prompt"));
  }
  return out;
}

// ── NetworkPolicyReport ──────────────────────────────────────────────────────────────────────────

export const NETWORK_POLICY_REPORT_SCHEMA = "galerina.network.report.v1";

export function createNetworkPolicyReport(input) {
  const validated = [];
  const denied = [];
  const diagnostics = [];
  input.destinations.forEach((destination, index) => {
    const found = [...validateDestination(destination, input.policy), ...validateTlsRequirement(destination, input.policy)]
      .map((d) => Object.freeze({ ...d, path: `destinations.${index}.${d.path ?? ""}`.replace(/\.$/, "") }));
    if (found.length === 0) validated.push(destination);
    else {
      denied.push(typeof destination?.name === "string" && destination.name.length > 0 ? destination.name : `#${index}`);
      diagnostics.push(...found);
    }
  });
  const webhookPolicies = (input.webhookPolicies ?? []).map((w) => {
    const { secret: _secret, ...rest } = w;
    return Object.freeze(rest);
  });
  return Object.freeze({
    schemaVersion: NETWORK_POLICY_REPORT_SCHEMA,
    generatedAt: input.generatedAt,
    policy: input.policy,
    validatedDestinations: Object.freeze(validated),
    deniedDestinations: Object.freeze(denied),
    diagnostics: Object.freeze(diagnostics),
    webhookPolicies: Object.freeze(webhookPolicies),
  });
}

// ── Runtime Audit Wire (galerina.runtime.audit.v1) ───────────────────────────────────────────────

export const NETWORK_RUNTIME_AUDIT_SCHEMA = "galerina.runtime.audit.v1";
export const NETWORK_RUNTIME_AUDIT_CATEGORY = "network";

export const NETWORK_RUNTIME_AUDIT_EVENT_KEYS = Object.freeze([
  "schemaVersion",
  "eventId",
  "timestamp",
  "category",
  "status",
  "message",
  "runtime",
  "effect",
  "capability",
  "destination",
  "references",
  "metadata",
]);

export const NETWORK_RUNTIME_AUDIT_RUNTIME_KEYS = Object.freeze([
  "runtimeId",
  "environment",
  "target",
  "processId",
  "region",
]);

export const NETWORK_RUNTIME_AUDIT_STATUSES = Object.freeze([
  "allowed",
  "denied",
  "warning",
  "error",
  "executed",
  "verified",
]);

export const NETWORK_RUNTIME_AUDIT_REFERENCE_TYPES = Object.freeze([
  "proof",
  "denial",
  "evidence",
  "manifest",
  "policy",
]);

export const NETWORK_REPORT_RUNTIME_TARGETS = Object.freeze([
  "cpu",
  "node",
  "wasm",
  "browser-wasm",
  "wasi",
  "gpu",
  "optical_io",
  "photonic",
  "native",
  "serverless",
  "edge",
]);

const AUDIT_MESSAGE_MAX = 2048;

const wireDiag = (message, path) =>
  Object.freeze({
    code: FUNGI_NETWORK_CODES.RUNTIME_POLICY_UNAVAILABLE,
    severity: "error",
    message,
    path,
  });

function isAuditId(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isAuditIdK3", value) === 1;
}

function isAuditTimestamp(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isIsoUtcTimestampK3", value) === 1 && Number.isFinite(Date.parse(value));
}

function shortText(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function validateContext(ctx) {
  const out = [];
  if (!isAuditId(ctx.eventId)) out.push(wireDiag("eventId is invalid.", "eventId"));
  if (!isAuditTimestamp(ctx.timestamp)) out.push(wireDiag("timestamp must be ISO-8601 UTC.", "timestamp"));
  const rt = ctx.runtime;
  if (rt === null || typeof rt !== "object") {
    out.push(wireDiag("runtime must be a plain record.", "runtime"));
    return out;
  }
  for (const key of Object.keys(rt)) {
    if (!NETWORK_RUNTIME_AUDIT_RUNTIME_KEYS.includes(key)) {
      out.push(wireDiag(`Unknown runtime field ${key}.`, `runtime.${key}`));
    }
  }
  if (!isAuditId(rt.runtimeId)) out.push(wireDiag("runtime.runtimeId is invalid.", "runtime.runtimeId"));
  if (!shortText(rt.environment, 256)) out.push(wireDiag("runtime.environment is required.", "runtime.environment"));
  if (typeof rt.target !== "string" || !NETWORK_REPORT_RUNTIME_TARGETS.includes(rt.target)) {
    out.push(wireDiag("runtime.target is invalid.", "runtime.target"));
  }
  if (!shortText(rt.processId, 256)) out.push(wireDiag("runtime.processId is required.", "runtime.processId"));
  if ("region" in rt && rt.region !== undefined && !shortText(rt.region, 256)) {
    out.push(wireDiag("runtime.region must be a short string when present.", "runtime.region"));
  }
  return out;
}

function statusFromDiagnostics(diagnostics) {
  let errors = 0;
  let warnings = 0;
  for (const d of diagnostics) {
    if (d?.severity === "error") errors += 1;
    else if (d?.severity === "warning") warnings += 1;
  }
  const code = wasm.governance.auditEventStatus(Math.min(errors, 2147483647), Math.min(warnings, 2147483647));
  if (code === 2) return "denied";
  if (code === 1) return "warning";
  return "verified";
}

function freezeRuntime(runtime) {
  return Object.freeze(
    runtime.region === undefined
      ? { runtimeId: runtime.runtimeId, environment: runtime.environment, target: runtime.target, processId: runtime.processId }
      : { runtimeId: runtime.runtimeId, environment: runtime.environment, target: runtime.target, processId: runtime.processId, region: runtime.region },
  );
}

function finishEvent(ctx, input) {
  if (!shortText(input.message, AUDIT_MESSAGE_MAX)) {
    return { diagnostics: Object.freeze([wireDiag(`message must be 1..${AUDIT_MESSAGE_MAX} characters.`, "message")]) };
  }
  const metadata = Object.freeze({ ...input.metadata });
  const event = {
    schemaVersion: NETWORK_RUNTIME_AUDIT_SCHEMA,
    eventId: ctx.eventId,
    timestamp: ctx.timestamp,
    category: NETWORK_RUNTIME_AUDIT_CATEGORY,
    status: input.status,
    message: input.message,
    runtime: freezeRuntime(ctx.runtime),
    metadata,
  };
  if (shortText(input.destination, 512)) event.destination = input.destination;
  if (isAuditId(input.policyName)) {
    event.references = Object.freeze([Object.freeze({ type: "policy", id: input.policyName })]);
  }
  const frozen = Object.freeze(event);
  for (const key of Object.keys(frozen)) {
    if (!NETWORK_RUNTIME_AUDIT_EVENT_KEYS.includes(key)) {
      return { diagnostics: Object.freeze([wireDiag(`Unknown audit event field ${key}.`, key)]) };
    }
  }
  const encoded = JSON.stringify(frozen);
  if (encoded.includes('"secret"')) {
    return { diagnostics: Object.freeze([wireDiag("Audit event must not carry webhook secrets.", "event")]) };
  }
  return { event: frozen, diagnostics: Object.freeze([]) };
}

export function networkPolicyReportToRuntimeAuditEvent(report, ctx) {
  const contextDiags = validateContext(ctx);
  if (report === null || typeof report !== "object") {
    return { diagnostics: Object.freeze([...contextDiags, wireDiag("NetworkPolicyReport must be an object.", "report")]) };
  }
  if (report.schemaVersion !== NETWORK_POLICY_REPORT_SCHEMA) {
    return {
      diagnostics: Object.freeze([
        ...contextDiags,
        wireDiag("schemaVersion must be galerina.network.report.v1.", "report.schemaVersion"),
      ]),
    };
  }
  if (contextDiags.length > 0) return { diagnostics: Object.freeze(contextDiags) };
  const denied = report.deniedDestinations ?? [];
  const validated = report.validatedDestinations ?? [];
  const destination = denied[0] ?? (typeof validated[0]?.name === "string" ? validated[0].name : undefined);
  const args = {
    status: statusFromDiagnostics(report.diagnostics ?? []),
    message: `network-policy-report denied=${denied.length} validated=${validated.length}`,
    policyName: typeof report.policy?.name === "string" ? report.policy.name : "",
    metadata: {
      reportKind: "NetworkPolicyReport",
      reportSchema: NETWORK_POLICY_REPORT_SCHEMA,
      policyName: typeof report.policy?.name === "string" ? report.policy.name : "",
      deniedCount: String(denied.length),
      validatedCount: String(validated.length),
    },
  };
  if (typeof destination === "string" && destination.length > 0) {
    return finishEvent(ctx, { ...args, destination });
  }
  return finishEvent(ctx, args);
}

export function networkReportToRuntimeAuditEvent(report, ctx) {
  const contextDiags = validateContext(ctx);
  if (report === null || typeof report !== "object") {
    return { diagnostics: Object.freeze([...contextDiags, wireDiag("NetworkReport must be an object.", "report")]) };
  }
  if (contextDiags.length > 0) return { diagnostics: Object.freeze(contextDiags) };
  const hosts = report.outboundHosts ?? [];
  const destination = hosts[0];
  const args = {
    status: statusFromDiagnostics(report.diagnostics ?? []),
    message: `network-report diagnostics=${(report.diagnostics ?? []).length} outboundHosts=${hosts.length}`,
    policyName: typeof report.policy?.name === "string" ? report.policy.name : "",
    metadata: {
      reportKind: "NetworkReport",
      policyName: typeof report.policy?.name === "string" ? report.policy.name : "",
      diagnosticCount: String((report.diagnostics ?? []).length),
    },
  };
  if (typeof destination === "string" && destination.length > 0) {
    return finishEvent(ctx, { ...args, destination });
  }
  return finishEvent(ctx, args);
}
