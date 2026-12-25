// webhook.mjs — fail-closed HMAC-SHA256 webhook verification, freshness, and atomic replay/idempotency admission.

import { createHash, createHmac } from "node:crypto";
import { wasm, b, isSafeI32, isSafeI64, callByteValidator, callTwoBufferValidator } from "./_k3.mjs";

export const WEBHOOK_MIN_SECRET_BYTES = 32;
export const WEBHOOK_MAX_SECRET_BYTES = 4096;
export const WEBHOOK_MAX_AGE_CEILING_SECONDS = 600;
export const WEBHOOK_MAX_PAYLOAD_BYTES = 1_048_576;

const UTF8 = new TextEncoder();
const ok = Object.freeze({ valid: true, diagnostics: Object.freeze([]) });

function utf8ByteLengthUpTo(value, limit) {
  if (value.length > limit) return undefined;
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const first = value.charCodeAt(i);
    if (first <= 0x7f) bytes += 1;
    else if (first <= 0x7ff) bytes += 2;
    else if (first >= 0xd800 && first <= 0xdbff && i + 1 < value.length) {
      const second = value.charCodeAt(i + 1);
      if (second >= 0xdc00 && second <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
    if (bytes > limit) return undefined;
  }
  return bytes;
}

function invalid(code, message, path) {
  return Object.freeze({
    valid: false,
    reason: message,
    diagnostics: Object.freeze([Object.freeze({ code, severity: "error", message, path })]),
  });
}

function toHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

export function sha256Bytes(bytes) {
  const buf = createHash("sha256").update(bytes).digest();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
}

export function hmacSha256(key, message) {
  const buf = createHmac("sha256", key).update(message).digest();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
}

export function validateWebhookConfig(config) {
  if (config === null || typeof config !== "object") {
    return invalid("Galerina_NETWORK_WEBHOOK_CONFIG", "Webhook verification config must be an object.", "config");
  }
  if (typeof config.secret !== "string") {
    return invalid("Galerina_NETWORK_WEBHOOK_SECRET_WEAK", `Webhook secrets need at least ${WEBHOOK_MIN_SECRET_BYTES} bytes.`, "secret");
  }
  const secretBytes = utf8ByteLengthUpTo(config.secret, WEBHOOK_MAX_SECRET_BYTES);
  if (
    secretBytes === undefined ||
    !isSafeI32(secretBytes) ||
    wasm.webhook.webhookSecretLenVerdictK3(secretBytes) !== 1
  ) {
    return invalid("Galerina_NETWORK_WEBHOOK_SECRET_WEAK", secretBytes === undefined ? `Webhook secrets must not exceed ${WEBHOOK_MAX_SECRET_BYTES} bytes.` : `Webhook secrets need at least ${WEBHOOK_MIN_SECRET_BYTES} bytes.`, "secret");
  }
  if (config.algorithm !== "sha256") {
    return invalid("Galerina_NETWORK_WEBHOOK_ALGORITHM", "Webhook HMAC algorithm must be sha256.", "algorithm");
  }
  if (typeof config.headerName !== "string" || config.headerName.trim().length === 0) {
    return invalid("Galerina_NETWORK_WEBHOOK_HEADER", "Webhook signature headerName is required.", "headerName");
  }
  if (config.timestampHeader !== undefined && (typeof config.timestampHeader !== "string" || config.timestampHeader.trim().length === 0)) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_HEADER", "timestampHeader must be a non-empty string when supplied.", "timestampHeader");
  }
  if (!isSafeI32(config.maxAgeSeconds) || wasm.webhook.webhookMaxAgeVerdictK3(config.maxAgeSeconds) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_MAX_AGE", `maxAgeSeconds must be an integer in 1..${WEBHOOK_MAX_AGE_CEILING_SECONDS}.`, "maxAgeSeconds");
  }
  return ok;
}

export function verifyWebhookHmac(payload, signature, config, timestamp = "") {
  const configCheck = validateWebhookConfig(config);
  if (!configCheck.valid) return configCheck;
  if (typeof signature !== "string") {
    return invalid("Galerina_NETWORK_WEBHOOK_SIGNATURE_FORMAT", "Signature must be a string.", "signature");
  }
  if (typeof payload === "string") {
    const len = utf8ByteLengthUpTo(payload, WEBHOOK_MAX_PAYLOAD_BYTES);
    if (len === undefined || wasm.webhook.webhookPayloadLenVerdictK3(len) !== 1) {
      return invalid("Galerina_NETWORK_WEBHOOK_PAYLOAD_TOO_LARGE", `Webhook payload exceeds ${WEBHOOK_MAX_PAYLOAD_BYTES} UTF-8 bytes.`, "payload");
    }
  } else if (!(payload instanceof Uint8Array)) {
    return invalid("Galerina_NETWORK_WEBHOOK_PAYLOAD_INVALID", "Webhook payload must be a string or Uint8Array.", "payload");
  } else if (!isSafeI32(payload.byteLength) || wasm.webhook.webhookPayloadLenVerdictK3(payload.byteLength) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_PAYLOAD_TOO_LARGE", `Webhook payload exceeds ${WEBHOOK_MAX_PAYLOAD_BYTES} bytes.`, "payload");
  }

  const hasPrefix = callByteValidator(wasm.tokenValidators, "isSha256PrefixK3", signature) === 1;
  const provided = hasPrefix ? signature.slice(7) : signature;
  if (callByteValidator(wasm.tokenValidators, "isLowerHex64K3", provided) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_SIGNATURE_FORMAT", "Signature must be 64 lower-case hex digits.", "signature");
  }
  const bound = config.timestampHeader !== undefined;
  if (bound && callByteValidator(wasm.tokenValidators, "isWebhookTimestampDigitsK3", timestamp) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_REQUIRED", "A signed timestamp is required by this config.", "timestamp");
  }
  const body = typeof payload === "string" ? UTF8.encode(payload) : payload;
  if (!isSafeI32(body.byteLength) || wasm.webhook.webhookPayloadLenVerdictK3(body.byteLength) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_PAYLOAD_TOO_LARGE", `Webhook payload exceeds ${WEBHOOK_MAX_PAYLOAD_BYTES} bytes.`, "payload");
  }
  const prefix = bound ? UTF8.encode(`${timestamp}.`) : undefined;
  const message = prefix
    ? (() => {
        const bytes = new Uint8Array(prefix.length + body.length);
        bytes.set(prefix);
        bytes.set(body, prefix.length);
        return bytes;
      })()
    : body;
  const expected = toHex(hmacSha256(UTF8.encode(config.secret), message));
  const matched = callTwoBufferValidator(wasm.tokenValidators, "eqHex64K3", expected, provided) === 1;
  return matched
    ? ok
    : invalid("Galerina_NETWORK_WEBHOOK_SIGNATURE_MISMATCH", "Webhook signature does not verify.", "signature");
}

export function validateWebhookTimestamp(timestamp, maxAgeSeconds, nowSeconds) {
  const text = String(timestamp);
  if (callByteValidator(wasm.tokenValidators, "isWebhookTimestampDigitsK3", text) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_FORMAT", "Timestamp must be integer seconds.", "timestamp");
  }
  if (!isSafeI32(maxAgeSeconds) || wasm.webhook.webhookMaxAgeVerdictK3(maxAgeSeconds) !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_MAX_AGE", `maxAgeSeconds must be an integer in 1..${WEBHOOK_MAX_AGE_CEILING_SECONDS}.`, "maxAgeSeconds");
  }
  if (!isSafeI64(nowSeconds) || nowSeconds < 0) {
    return invalid("Galerina_NETWORK_WEBHOOK_CLOCK", "The caller clock must be integer seconds.", "nowSeconds");
  }
  const value = Number(text);
  const decision = wasm.runtimePolicy.webhookTimestampAgeDecisionI64(
    BigInt(value),
    BigInt(nowSeconds),
    BigInt(maxAgeSeconds),
  );
  if (decision === 2) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_FUTURE", "Webhook timestamp is in the future.", "timestamp");
  }
  if (decision !== 1) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_STALE", "Webhook timestamp is too old.", "timestamp");
  }
  return ok;
}

export function isAtomicAdmissionStore(value) {
  if (value === null || typeof value !== "object") return false;
  return typeof value.claim === "function";
}

export function observationalIdempotencyStoreLooksLikeGetPut(value) {
  if (value === null || typeof value !== "object") return false;
  return typeof value.get === "function" && typeof value.put === "function" && typeof value.claim !== "function";
}

export function refuseObservationalIdempotencyAdmission(store) {
  void store;
  return Object.freeze([
    Object.freeze({
      code: "Galerina_NETWORK_IDEMPOTENCY_STORE_FAILED",
      severity: "error",
      message: "Observational IdempotencyStore get/put is not admission. Use AtomicAdmissionStore.claim; never read-then-write.",
      path: "store",
    }),
  ]);
}

async function claimOnce(scope, key, store, ttlSeconds, code) {
  if (typeof key !== "string" || callByteValidator(wasm.tokenValidators, "isAdmissionKeyK3", key) !== 1) {
    return [{ code: `${code}_KEY_INVALID`, severity: "error", message: "Admission keys must be 8..200 safe characters.", path: "key" }];
  }
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) {
    return [{ code: `${code}_TTL_INVALID`, severity: "error", message: "TTL must be a positive integer.", path: "ttlSeconds" }];
  }
  const hasStore = store !== null && typeof store === "object";
  const hasClaim = isAtomicAdmissionStore(store);
  const isObs = observationalIdempotencyStoreLooksLikeGetPut(store);
  if (!hasStore || !hasClaim || isObs) {
    wasm.runtimePolicy.atomicStoreClaimVerdictK3(b(hasStore), b(hasClaim), b(isObs), 0);
    return [{ code: `${code}_STORE_FAILED`, severity: "error", message: "Admission store failed; refusing (fail-closed).", path: "store" }];
  }
  let result;
  try {
    result = await store.claim(scope, key, ttlSeconds);
  } catch {
    wasm.runtimePolicy.atomicStoreClaimVerdictK3(1, 1, 0, 3);
    return [{ code: `${code}_STORE_FAILED`, severity: "error", message: "Admission store failed; refusing (fail-closed).", path: "store" }];
  }
  const resultCode = result === "claimed" ? 1 : result === "duplicate" ? 2 : 0;
  const verdict = wasm.runtimePolicy.atomicStoreClaimVerdictK3(1, 1, 0, resultCode);
  if (verdict === 1) return [];
  if (resultCode === 2) {
    return [{ code: `${code}_DUPLICATE`, severity: "error", message: "Key was already admitted.", path: "key" }];
  }
  return [{ code: `${code}_STORE_FAILED`, severity: "error", message: "Admission store returned an unknown result; refusing.", path: "store" }];
}

export function validateReplayProtection(id, store, ttlSeconds = WEBHOOK_MAX_AGE_CEILING_SECONDS) {
  return claimOnce("webhook-replay", id, store, ttlSeconds, "Galerina_NETWORK_REPLAY");
}

export function validateIdempotency(key, store, ttlSeconds = 86_400) {
  return claimOnce("idempotency", key, store, ttlSeconds, "Galerina_NETWORK_IDEMPOTENCY");
}

export async function admitWebhook(input) {
  if (input === null || typeof input !== "object") {
    return invalid("Galerina_NETWORK_WEBHOOK_INPUT", "Webhook admission input must be an object.", "input");
  }
  const configCheck = validateWebhookConfig(input.config);
  if (!configCheck.valid) return configCheck;
  if (input.config.timestampHeader === undefined) {
    return invalid("Galerina_NETWORK_WEBHOOK_TIMESTAMP_UNBOUND", "admitWebhook needs a config whose timestampHeader binds the timestamp into the MAC.", "config.timestampHeader");
  }
  const mac = verifyWebhookHmac(input.payload, input.signature, input.config, input.timestamp);
  if (!mac.valid) return mac;
  const fresh = validateWebhookTimestamp(input.timestamp, input.config.maxAgeSeconds, input.nowSeconds);
  if (!fresh.valid) return fresh;
  const replay = await validateReplayProtection(input.deliveryId, input.store, input.config.maxAgeSeconds);
  const verdict = wasm.webhook.webhookAdmissionVerdictK3(1, 1, 1, replay.length === 0 ? 1 : -1);
  if (verdict !== 1 || replay.length > 0) {
    return Object.freeze({ valid: false, reason: replay[0]?.message ?? "Replay admission refused.", diagnostics: Object.freeze([...replay]) });
  }
  return ok;
}
