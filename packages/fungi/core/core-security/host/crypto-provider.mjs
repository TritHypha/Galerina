// crypto-provider.mjs - Zero-trust CryptoProvider host adapter backed by security_hold_and_provider.wasm & security_token_validators.wasm.
import { evalSliceK3, holdProviderWasm, isSafeI32, tokenValidators } from "./_k3.mjs";

export const CRYPTO_PROVIDER_SCHEMA = "fungi.security.crypto-provider.v1";
export const CRYPTO_PROVIDER_V2_SCHEMA = "fungi.security.crypto-provider.v2";
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

const FUNGI_CRYPTO_BCRYPT_INPUT_TOO_LONG = "FUNGI_CRYPTO_BCRYPT_INPUT_TOO_LONG";
const BCRYPT_INPUT_TOO_LONG_MESSAGE = "bcrypt input exceeds 72 UTF-8 bytes and is refused.";

export const FUNGI_CRYPTO_PROVIDER_REQUIRED = "FUNGI-CRYPTO-001";
export const FUNGI_CRYPTO_PROVIDER_THREW = "FUNGI-CRYPTO-002";
export const FUNGI_CRYPTO_PROVIDER_MALFORMED = "FUNGI-CRYPTO-003";
export const FUNGI_CRYPTO_PROVIDER_SCHEMA = "FUNGI-CRYPTO-004";

function refused(code, message) {
  return { ok: false, code, message };
}

function utf8ByteLength(input) {
  if (typeof input !== "string") return input.byteLength;
  let bytes = 0;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
    if (bytes > MAX_BCRYPT_PASSWORD_BYTES) return bytes;
  }
  return bytes;
}

export function isBcryptInputWithinLimit(input) {
  const byteLen = utf8ByteLength(input);
  if (!isSafeI32(byteLen)) return false;
  return holdProviderWasm.isBcryptLengthWithinLimitK3(byteLen) === 1;
}

function isObject(value) {
  return typeof value === "object" && value !== null;
}

function algToCode(algorithm) {
  if (algorithm === "bcrypt") return 0;
  if (algorithm === "argon2id") return 1;
  return -1;
}

function opToCode(op) {
  if (op === "password-hash") return 0;
  if (op === "password-verify") return 1;
  if (op === "password-verify-bytes") return 2;
  return -1;
}

function hashPrefixOk(algorithm, hash) {
  if (typeof hash !== "string") return false;
  if (algorithm === "bcrypt") {
    return evalSliceK3(tokenValidators, "hasBcryptHashPrefixK3", hash, 4096) === 1;
  }
  return evalSliceK3(tokenValidators, "hasArgon2HashPrefixK3", hash, 4096) === 1;
}

async function invokeCryptoProviderWithSchema(provider, request, expectedSchema) {
  const reqAlgCode = algToCode(request.algorithm);
  const reqOpCode = opToCode(request.op);
  const bcryptOk = request.algorithm === "bcrypt"
    ? (isBcryptInputWithinLimit(request.op === "password-verify-bytes" ? request.plaintextBytes : request.plaintext) ? 1 : 0)
    : 1;
  const hasProvider = provider !== undefined ? 1 : 0;
  const isObj = isObject(provider) ? 1 : 0;
  const schemaOk = isObj === 1 && provider.schema === expectedSchema ? 1 : 0;
  const invokeIsFn = isObj === 1 && typeof provider.invoke === "function" ? 1 : 0;

  const pre = holdProviderWasm.cryptoProviderPreCheckCode(
    reqAlgCode,
    bcryptOk,
    hasProvider,
    isObj,
    schemaOk,
    invokeIsFn,
  );
  if (pre === 1) return refused(FUNGI_CRYPTO_BCRYPT_INPUT_TOO_LONG, BCRYPT_INPUT_TOO_LONG_MESSAGE);
  if (pre === 2) {
    return refused(
      FUNGI_CRYPTO_PROVIDER_REQUIRED,
      "Password/BCrypt/Argon2 calls require an injected CryptoProvider.",
    );
  }
  if (pre !== 0) {
    return refused(
      FUNGI_CRYPTO_PROVIDER_SCHEMA,
      `CryptoProvider schema must be ${expectedSchema}.`,
    );
  }

  let raw;
  try {
    raw = await provider.invoke(request);
  } catch {
    return refused(
      FUNGI_CRYPTO_PROVIDER_THREW,
      "CryptoProvider threw; the call is refused closed.",
    );
  }

  const rawObj = isObject(raw);
  const resOk = rawObj && raw.ok === true ? 1 : (rawObj && raw.ok === false ? 0 : -1);
  const resKindCode = rawObj && raw.kind === "hash" ? 0 : (rawObj && raw.kind === "verify" ? 1 : -1);
  const resAlgCode = rawObj ? algToCode(raw.algorithm) : -1;
  const hasCode = rawObj && typeof raw.code === "string" && raw.code !== "" ? 1 : 0;
  const hasMsg = rawObj && typeof raw.message === "string" ? 1 : 0;
  const hasHash = rawObj && typeof raw.hash === "string" && raw.hash !== "" ? 1 : 0;
  const isBoolMatch = rawObj && (raw.matches === true || raw.matches === false) ? 1 : 0;
  const prefixOk = resOk === 1 && resKindCode === 0 && resAlgCode >= 0 && hasHash === 1
    ? (hashPrefixOk(raw.algorithm, raw.hash) ? 1 : 0)
    : 0;

  const verdict = holdProviderWasm.cryptoProviderResultVerdictK3(
    reqAlgCode,
    reqOpCode,
    resOk,
    resKindCode,
    resAlgCode,
    prefixOk,
    hasCode,
    hasMsg,
    hasHash,
    isBoolMatch,
  );
  if (verdict !== 1) {
    if (resOk === 1 && resKindCode === 0 && hasHash === 1 && resAlgCode >= 0 && prefixOk === 0) {
      return refused(
        FUNGI_CRYPTO_PROVIDER_MALFORMED,
        "CryptoProvider hash does not match the requested algorithm prefix.",
      );
    }
    if (resOk === 1 && resKindCode === 0 && resAlgCode !== reqAlgCode) {
      return refused(
        FUNGI_CRYPTO_PROVIDER_MALFORMED,
        "CryptoProvider hash algorithm does not match the request.",
      );
    }
    if (resOk === 1 && reqOpCode === 0 && resKindCode !== 0) {
      return refused(
        FUNGI_CRYPTO_PROVIDER_MALFORMED,
        "CryptoProvider hash request did not return a hash.",
      );
    }
    if (resOk === 1 && reqOpCode !== 0 && resKindCode !== 1) {
      return refused(
        FUNGI_CRYPTO_PROVIDER_MALFORMED,
        "CryptoProvider verify request did not return a verify result.",
      );
    }
    return refused(
      FUNGI_CRYPTO_PROVIDER_MALFORMED,
      "CryptoProvider returned a result outside the closed set.",
    );
  }
  return raw;
}

export function invokeCryptoProvider(provider, request) {
  return invokeCryptoProviderWithSchema(provider, request, CRYPTO_PROVIDER_SCHEMA);
}

export function invokeCryptoProviderV2(provider, request) {
  return invokeCryptoProviderWithSchema(provider, request, CRYPTO_PROVIDER_V2_SCHEMA);
}
