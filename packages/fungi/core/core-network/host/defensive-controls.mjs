// defensive-controls.mjs — RD-0325 proxy trust & RD-0326 enumeration-resistant controls.

import { wasm, b, isSafeI32, callByteValidator } from "./_k3.mjs";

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

export const SECURE_PAGINATION = Object.freeze({ defaultLimit: 25, maxLimit: 100 });
export const OPAQUE_ID_MIN_LENGTH = 16;

export function proxyIsTrusted(evidence) {
  const code = PROXY_METHOD_TO_CODE[evidence?.method] ?? -1;
  return wasm.egressDefensive.proxyTrustVerdictK3(
    code,
    b(evidence?.mtlsClientCertVerified === true),
    b(evidence?.mtlsSubjectPinned === true),
    b(evidence?.gatewayTokenVerified === true),
  ) === 1;
}

export function resolveClientAddress(input) {
  const trusted = proxyIsTrusted(input.proxy);
  const firstHop = typeof input.forwardedFor === "string"
    ? input.forwardedFor.split(",")[0].trim()
    : "";
  const useForwarded = wasm.egressDefensive.clientAddressSource(b(trusted), b(firstHop.length > 0)) === 1;
  if (useForwarded) {
    return { clientIp: firstHop, source: "forwarded", proxyTrusted: true };
  }
  return { clientIp: input.socketPeer, source: "socket-peer", proxyTrusted: trusted };
}

export function uniformResourceResponse(outcome, notFoundStatus = 404) {
  const code = RESOURCE_OUTCOME_TO_CODE[outcome] ?? -1;
  const status = wasm.egressDefensive.uniformResourceStatus(code, notFoundStatus === 403 ? 403 : 404);
  if (status === 200) return { status: 200, code: "ok", authorized: true };
  return { status: status === 403 ? 403 : 404, code: "not_found", authorized: false };
}

export function uniformAuthResponse(outcome) {
  const code = AUTH_OUTCOME_TO_CODE[outcome] ?? -1;
  const status = wasm.egressDefensive.uniformAuthStatus(code);
  if (status === 200) return { status: 200, code: "ok", authenticated: true };
  return { status: 401, code: "invalid_credentials", authenticated: false };
}

export function boundPageLimit(requested, policy = SECURE_PAGINATION) {
  const hasReq = requested !== undefined && Number.isInteger(requested) && requested > 0 && requested <= 2147483647;
  const limit = wasm.egressDefensive.boundPageLimit(
    b(hasReq),
    hasReq ? requested : 0,
    isSafeI32(policy.defaultLimit) ? policy.defaultLimit : 25,
    isSafeI32(policy.maxLimit) ? policy.maxLimit : 100,
  );
  if (requested === undefined || !Number.isInteger(requested) || requested <= 0) {
    return { limit, clamped: requested !== undefined, reason: "absent-or-invalid-defaulted" };
  }
  if (requested > policy.maxLimit) {
    return { limit, clamped: true, reason: "exceeds-max-capped" };
  }
  return { limit, clamped: false, reason: "within-bounds" };
}

export function isOpaqueId(id) {
  if (typeof id !== "string") return false;
  const s = id.trim();
  return callByteValidator(wasm.tokenValidators, "isOpaqueIdTokenK3", s) === 1;
}
