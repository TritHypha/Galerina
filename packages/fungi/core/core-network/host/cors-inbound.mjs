// cors-inbound.mjs — CORS guard, inbound port/protocol guard, rate limit parser & fixed-window RateLimiter.

import { wasm, b, isSafeI32, isSafeI64 } from "./_k3.mjs";

const DEFAULT_CORS_METHODS = ["GET", "HEAD", "POST"];

export function guardCorsRequest(req, policy) {
  const isPreflight = req.isPreflight === true;
  const rawOrigin = (req.origin ?? "").trim();
  const isNullOrigin = rawOrigin.toLowerCase() === "null";
  const origins = policy.allowedOrigins;
  const wildcard = origins.includes("*");
  const allowCredentials = policy.allowCredentials === true;
  const exact = rawOrigin.length > 0 && origins.includes(rawOrigin);
  const methods = policy.allowedMethods ?? DEFAULT_CORS_METHODS;
  const allowHeaders = policy.allowedHeaders ?? [];

  const reqMethod = (req.requestMethod ?? "").toUpperCase();
  const methodOk = reqMethod.length > 0 && methods.map((m) => m.toUpperCase()).includes(reqMethod);
  const allowedLower = new Set(allowHeaders.map((h) => h.toLowerCase()));
  const unlisted = isPreflight ? (req.requestHeaders ?? []).map((h) => h.toLowerCase()).filter((h) => !allowedLower.has(h)) : [];
  const headersOk = unlisted.length === 0;

  const d = wasm.corsInbound.corsDecision(
    b(rawOrigin.length > 0),
    b(isNullOrigin),
    b(wildcard),
    b(allowCredentials),
    b(exact),
    b(isPreflight),
    b(methodOk),
    b(headersOk),
  );

  if (d === 0) {
    return { allowed: true, reason: "no Origin header — not a cross-origin request", isPreflight };
  }
  if (d === 2) {
    return { allowed: false, reason: "null Origin denied (deny-by-default)", code: "Galerina_NETWORK_CORS_NULL_ORIGIN", isPreflight };
  }
  if (d === 3) {
    return { allowed: false, reason: "wildcard origin combined with credentials is forbidden (misconfiguration)", code: "Galerina_NETWORK_CORS_WILDCARD_CREDENTIALS", isPreflight };
  }
  if (d === 4) {
    return { allowed: false, reason: `origin ${rawOrigin} is not on the CORS allow-list (deny-by-default)`, code: "Galerina_NETWORK_CORS_ORIGIN_DENIED", isPreflight };
  }
  if (d === 5) {
    return { allowed: false, reason: `preflight method ${reqMethod || "(none)"} is not allowed`, code: "Galerina_NETWORK_CORS_METHOD_DENIED", isPreflight };
  }
  if (d === 6) {
    return { allowed: false, reason: `preflight requests disallowed header(s): ${unlisted.join(", ")}`, code: "Galerina_NETWORK_CORS_HEADER_DENIED", isPreflight };
  }

  const allowOriginHeader = wildcard && !allowCredentials && !exact ? "*" : rawOrigin;
  const headers = {
    "Access-Control-Allow-Origin": allowOriginHeader,
    Vary: "Origin",
  };
  if (allowCredentials) headers["Access-Control-Allow-Credentials"] = "true";
  if (isPreflight) {
    headers["Access-Control-Allow-Methods"] = methods.join(", ");
    if (allowHeaders.length > 0) headers["Access-Control-Allow-Headers"] = allowHeaders.join(", ");
    if (policy.maxAgeSec !== undefined && Number.isFinite(policy.maxAgeSec) && policy.maxAgeSec >= 0) {
      headers["Access-Control-Max-Age"] = String(Math.floor(policy.maxAgeSec));
    }
  }
  return { allowed: true, reason: `origin ${rawOrigin} admitted`, headers, isPreflight };
}

export function guardInboundRequest(req, policy) {
  const portOk = Number.isInteger(req.port) && req.port >= 0 && req.port <= 65535;
  const inbound = (policy.endpoints ?? []).filter((e) => e.direction === "inbound");
  const portMatches = (e) => e.ports === undefined || e.ports.length === 0 || e.ports.includes(req.port);
  const hasReqProto = req.protocol !== undefined;
  const denyMatches = (e) =>
    wasm.corsInbound.inboundDenyRuleMatchK3(
      b(portMatches(e)),
      b(hasReqProto),
      b(hasReqProto && e.protocol === req.protocol),
    ) === 1;
  const allowMatches = (e) =>
    wasm.corsInbound.inboundAllowRuleMatchK3(
      b(portMatches(e)),
      b(hasReqProto),
      b(hasReqProto && e.protocol === req.protocol),
    ) === 1;

  const hasDeny = inbound.some((e) => e.effect === "deny" && denyMatches(e));
  const hasAllow = inbound.some((e) => e.effect === "allow" && allowMatches(e));
  const d = wasm.corsInbound.inboundDecision(b(portOk), b(hasDeny), b(hasAllow), b(policy.defaultEffect === "allow"));

  if (d === 2) {
    return { allowed: false, reason: `invalid inbound port ${req.port}`, code: "Galerina_NETWORK_INBOUND_BAD_PORT" };
  }
  if (d === 3) {
    return { allowed: false, reason: `inbound port ${req.port} matched an explicit deny rule`, code: "Galerina_NETWORK_INBOUND_DENIED" };
  }
  if (d === 0) {
    return { allowed: true, reason: `inbound port ${req.port} admitted by an allow rule` };
  }
  if (d === 1) {
    return { allowed: true, reason: `inbound port ${req.port}: no matching rule, defaultEffect=allow` };
  }
  return { allowed: false, reason: `inbound port ${req.port} matched no allow rule (deny-by-default)`, code: "Galerina_NETWORK_INBOUND_DENY_DEFAULT" };
}

const UNIT_MS = Object.freeze({
  s: 1_000, sec: 1_000, secs: 1_000, second: 1_000, seconds: 1_000,
  m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000,
  h: 3_600_000, hr: 3_600_000, hrs: 3_600_000, hour: 3_600_000, hours: 3_600_000,
  d: 86_400_000, day: 86_400_000, days: 86_400_000,
});

export function parseRateLimit(limit) {
  const m = /^\s*(\d+)\s*\/\s*(\d+)?\s*([a-z]+)\s*$/i.exec(limit ?? "");
  if (m === null) return null;
  const count = Number(m[1]);
  const unitCount = m[2] !== undefined ? Number(m[2]) : 1;
  const windowMs = UNIT_MS[(m[3] ?? "").toLowerCase()];
  if (!Number.isFinite(count) || count <= 0) return null;
  if (windowMs === undefined || !Number.isFinite(unitCount) || unitCount <= 0) return null;
  const totalWindowMs = windowMs * unitCount;
  if (count > 1_000_000_000 || totalWindowMs > 366 * 86_400_000) return null;
  return { count, windowMs: totalWindowMs };
}

export function rateLimitKey(rule, ctx = {}) {
  const dim =
    rule.scope === "ip" ? (ctx.ip ?? "?") :
    rule.scope === "service" ? (ctx.service ?? "?") :
    rule.scope === "route" ? (ctx.route ?? "?") :
    rule.scope === "tenant" ? (ctx.tenant ?? "?") :
    "*";
  return JSON.stringify([rule.name, rule.scope, dim]);
}

export class RateLimiter {
  #windows = new Map();

  consume(key, rule, nowMs) {
    const parsed = parseRateLimit(rule.limit);
    if (parsed === null || !isSafeI32(parsed.count)) {
      return { allowed: false, remaining: 0, resetMs: nowMs, code: "Galerina_NETWORK_RATELIMIT_UNPARSEABLE" };
    }
    const { count, windowMs } = parsed;
    const w = this.#windows.get(key);
    let decision;
    if (isSafeI64(nowMs) && (w === undefined || isSafeI64(w.start)) && isSafeI64(windowMs)) {
      decision = wasm.runtimePolicy.rateLimitWindowDecisionI64(
        b(w !== undefined),
        BigInt(nowMs),
        BigInt(w !== undefined ? w.start : 0),
        BigInt(windowMs),
        w !== undefined ? Math.min(w.count, 2147483647) : 0,
        count,
      );
    } else {
      if (w === undefined || nowMs - w.start >= windowMs) decision = 1;
      else decision = wasm.corsInbound.rateLimitVerdictK3(Math.min(w.count, 2147483647), count) === 1 ? 2 : -1;
    }

    if (decision === 1) {
      this.#windows.set(key, { start: nowMs, count: 1 });
      return { allowed: true, remaining: count - 1, resetMs: nowMs + windowMs };
    }
    if (decision === 2 && w !== undefined) {
      w.count += 1;
      return { allowed: true, remaining: count - w.count, resetMs: w.start + windowMs };
    }
    return { allowed: false, remaining: 0, resetMs: (w ? w.start : nowMs) + windowMs, code: "Galerina_NETWORK_RATELIMIT_EXCEEDED" };
  }

  prune(nowMs, maxAgeMs) {
    for (const [k, w] of this.#windows) {
      if (nowMs - w.start > maxAgeMs) this.#windows.delete(k);
    }
  }
}
