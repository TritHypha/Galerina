// wasm-runtime.mjs — zero-trust WASM TCB host adapter for core-runtime-wasm.
// All admission precedence, resource quotas, handle/fuel bounds, record-ABI bounds,
// import allowlists, effect-grant names, and secret-copy K3 verdicts execute in
// zero-import .wasm modules (record_abi_policy, wasm_runtime_policy,
// wasm_token_validators, wasm_host_bounds_policy, wasm_abi_and_grant_policy).

import { createHash, generateKeyPairSync, sign as edSign, verify as edVerify } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  wasm, b, isSafeI32, isSafeI64, callByteValidator, callTwoStringEqualK3,
} from "./_k3.mjs";
import {
  HOST_MONEY_MINOR_UNITS, admitMoneyAmount, parseDec, isExactTrapLabel,
  decAdd, decSub, decMul, decNeg, decCompare, decDiv, decRem, decFromInt,
} from "./decimal-core.mjs";

export const WAT_HEAP_BASE = wasm.recordAbi.watHeapBase();
export const WAT_REC_FIELD_SIZE = wasm.recordAbi.watRecFieldSize();

export const MAX_WASM_ARRAYS = wasm.hostBounds.maxWasmArrays();
export const MAX_WASM_ARRAY_ITEMS = wasm.hostBounds.maxWasmArrayItems();
export const MAX_WASM_STRINGS = wasm.hostBounds.maxWasmStrings();
export const MAX_WASM_STRING_CHARS = wasm.hostBounds.maxWasmStringChars();
export const MAX_WASM_HOST_RECORDS = wasm.hostBounds.maxWasmHostRecords();
export const MAX_RECORD_COPY_DEPTH = wasm.hostBounds.maxRecordCopyDepth();
export const MAX_RECORD_COPY_NODES = wasm.hostBounds.maxRecordCopyNodes();
const MAX_COPIED_RECORD_WORDS = wasm.hostBounds.maxCopiedRecordWords();
const UNBOUND_GUEST_WORDS = wasm.hostBounds.unboundGuestWords();

export function wasmHash(wasmBytes) {
  return createHash("sha256").update(wasmBytes).digest("hex");
}

export function generateRunnerKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

const WASM_ADMIT_DOMAIN = "FUNGI-WASM-ADMIT-v1";
function admissionPreimage(sha256Hex, profile) {
  return Buffer.from(`${WASM_ADMIT_DOMAIN}\0${sha256Hex}\0${profile}`, "utf8");
}

export function signWasm(wasmBytes, privateKeyPem, profile = "dev") {
  const sha256 = wasmHash(wasmBytes);
  const sig = edSign(null, admissionPreimage(sha256, profile), {
    key: privateKeyPem,
    dsaEncoding: "ieee-p1363",
  });
  return { sha256, signature: Buffer.from(sig).toString("base64"), profile };
}

export function verifyWasm(wasmBytes, attestation, policy) {
  const reqCert = Boolean(policy?.requireCertifiedProfile);
  const reqSig = wasm.wasmRuntime.effectiveRequireSigned(
    b(Boolean(policy?.requireSigned)),
    b(reqCert),
  ) === 1;
  const hash = wasmHash(wasmBytes);
  const hasAtt = attestation !== undefined && attestation !== null;
  const hashMatches = hasAtt
    && typeof attestation.sha256 === "string"
    && callTwoStringEqualK3(wasm.tokenValidators, attestation.sha256, hash) === 1;
  const profCode = hasAtt && typeof attestation.profile === "string"
    ? callByteValidator(wasm.tokenValidators, "runnerProfileCode", attestation.profile)
    : -1;
  const isCert = profCode === 2;
  const pinActive = Array.isArray(policy?.allowedHashes) && policy.allowedHashes.length > 0;
  const hashPinned = pinActive && policy.allowedHashes.some(
    (h) => typeof h === "string" && callTwoStringEqualK3(wasm.tokenValidators, h, hash) === 1,
  );
  const hasSig = hasAtt && Boolean(attestation.signature);
  const hasPub = Boolean(policy?.publicKeyPem);

  let sigVerified = false;
  let sigErrMsg = null;
  if (hasAtt && hashMatches && (!reqCert || isCert) && (!pinActive || hashPinned) && reqSig && hasSig && hasPub) {
    try {
      sigVerified = edVerify(
        null,
        admissionPreimage(hash, attestation.profile),
        { key: policy.publicKeyPem, dsaEncoding: "ieee-p1363" },
        Buffer.from(attestation.signature, "base64"),
      );
    } catch (e) {
      sigVerified = false;
      sigErrMsg = e instanceof Error ? e.message : String(e);
    }
  }

  const code = wasm.wasmRuntime.verifyWasmCode(
    b(hasAtt),
    b(hashMatches),
    b(reqCert),
    b(isCert),
    b(pinActive),
    b(hashPinned),
    b(reqSig),
    b(hasSig),
    b(hasPub),
    b(sigVerified),
  );
  const verdictK3 = wasm.wasmRuntime.verifyWasmVerdictK3(
    b(hasAtt),
    b(hashMatches),
    b(reqCert),
    b(isCert),
    b(pinActive),
    b(hashPinned),
    b(reqSig),
    b(hasSig),
    b(hasPub),
    b(sigVerified),
  );

  if (code === 0 && verdictK3 === 1) return { ok: true, hash };
  if (code === 1) return { ok: false, reason: "no attestation provided", hash };
  if (code === 2) return { ok: false, reason: `attestation hash ${attestation?.sha256} \u2260 binary hash ${hash}`, hash };
  if (code === 3) return { ok: false, reason: `certified profile required, attestation is "${attestation?.profile}"`, hash };
  if (code === 4) return { ok: false, reason: `binary hash not pinned: ${hash}`, hash };
  if (code === 5) return { ok: false, reason: "signature required but absent", hash };
  if (code === 6) return { ok: false, reason: "no public key configured to verify signature", hash };
  if (code === 7) {
    return {
      ok: false,
      reason: sigErrMsg !== null ? `signature check error: ${sigErrMsg}` : "signature verification failed",
      hash,
    };
  }
  return { ok: false, reason: "fungi policy gate denied admission", hash };
}

const FACTORY_HOST_RUNTIMES = new WeakSet();

export const WASM_EFFECT_GRANT_ABI = Object.freeze([
  Object.freeze({ module: "host", name: "audit.write", effect: "audit.write", params: Object.freeze(["i32", "i32"]), results: Object.freeze(["i32"]) }),
  Object.freeze({ module: "host", name: "audit.log", effect: "audit.write", params: Object.freeze(["i32", "i32"]), results: Object.freeze(["i32"]) }),
]);

const WASM_ABI_VALUE_TYPE = Object.freeze({ i32: 0x7f });

function encodeWasmU32(value) {
  if (!isSafeI64(value) || wasm.abiGrant.wasmU32RangeVerdictK3(BigInt(value)) !== 1) {
    throw new RangeError("Wasm section length is outside u32 range");
  }
  const bytes = [];
  let remaining = value;
  do {
    let byte = remaining & 0x7f;
    remaining = Math.floor(remaining / 0x80);
    if (remaining !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (remaining !== 0);
  return bytes;
}

function encodeWasmName(value) {
  const bytes = Array.from(new TextEncoder().encode(value));
  return [...encodeWasmU32(bytes.length), ...bytes];
}

const effectGrantSignatureModules = new Map();

function effectGrantSignatureModule(entry) {
  const key = `${entry.params.join(",")}->${entry.results.join(",")}`;
  const existing = effectGrantSignatureModules.get(key);
  if (existing) return existing;

  const encodeTypes = (types) => types.map((type) => {
    const code = WASM_ABI_VALUE_TYPE[type];
    if (code === undefined) throw new TypeError(`unsupported Wasm effect-grant type '${type}'`);
    return code;
  });
  const signature = [
    0x60,
    ...encodeWasmU32(entry.params.length), ...encodeTypes(entry.params),
    ...encodeWasmU32(entry.results.length), ...encodeTypes(entry.results),
  ];
  const typePayload = [...encodeWasmU32(1), ...signature];
  const importPayload = [
    ...encodeWasmU32(1), ...encodeWasmName("bridge"), ...encodeWasmName("callback"), 0x00, 0x00,
  ];
  const exportPayload = [...encodeWasmU32(1), ...encodeWasmName("callback"), 0x00, 0x00];
  const section = (id, payload) => [id, ...encodeWasmU32(payload.length), ...payload];
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, typePayload),
    ...section(2, importPayload),
    ...section(7, exportPayload),
  ]);
  const compiled = new WebAssembly.Module(bytes);
  effectGrantSignatureModules.set(key, compiled);
  return compiled;
}

function typeEffectGrantHandler(entry, handler) {
  const bridge = new WebAssembly.Instance(effectGrantSignatureModule(entry), {
    bridge: { callback: handler },
  });
  const callback = bridge.exports.callback;
  if (typeof callback !== "function") {
    throw new TypeError(`Wasm effect-grant signature bridge did not export '${entry.name}'`);
  }
  return callback;
}

export const FUNGI_WASM_GRANT_001 = Object.freeze({
  code: "FUNGI-WASM-GRANT-001",
  name: "EFFECT_GRANT_NOT_ALLOWLISTED",
  severity: "error",
});

function makeEffectGrantDiag(detail) {
  return new Error(`${FUNGI_WASM_GRANT_001.code}: ${detail} (deny-by-default; fail-closed)`);
}

function refuseHostCopy(detail) {
  throw new Error(`FUNGI-WASM-HOST-001: ${detail}`);
}

function admitCopyFields(fields, depth) {
  const len = Array.isArray(fields) ? fields.length : 0;
  const code = wasm.hostBounds.copyFieldsHeaderCode(
    isSafeI32(len) ? len : -1,
    isSafeI32(depth) ? depth : -1,
  );
  if (!Array.isArray(fields) || code === 1) {
    refuseHostCopy(`layout fieldCount=${Array.isArray(fields) ? String(fields.length) : "invalid"}`);
  }
  if (code === 2) {
    refuseHostCopy(`nested record copy exceeded depth ${MAX_RECORD_COPY_DEPTH}`);
  }
  if (code !== 0) refuseHostCopy("invalid layout header");
  for (const field of fields) {
    if (field === null || typeof field !== "object") refuseHostCopy("invalid layout field");
    if (field.kind === "i32") continue;
    if (field.kind === "record") {
      admitCopyFields(field.fields, depth + 1);
      continue;
    }
    refuseHostCopy("invalid layout kind");
  }
}

function zeroCopyShape(fields) {
  return fields.map((field) => (field.kind === "i32" ? 0 : zeroCopyShape(field.fields)));
}

function freezeCopyRow(row) {
  return Object.freeze(row.map((cell) => (Array.isArray(cell) ? freezeCopyRow(cell) : cell)));
}

function copyGuestRecord(view, ptr, fields, depth, visiting, nodes) {
  nodes.count += 1;
  const ptrSafe = Number.isSafeInteger(ptr);
  const ptrAboveBase = ptrSafe && ptr >= WAT_HEAP_BASE;
  const ptrAligned = ptrSafe && (ptr & 3) === 0;
  const isCyclic = ptrSafe && visiting.has(ptr);
  const start = ptrSafe ? (ptr >>> 2) : -1;
  const code = wasm.hostBounds.copyGuestNodeCode(
    isSafeI32(depth) ? depth : -1,
    isSafeI32(nodes.count) ? nodes.count : -1,
    b(ptrSafe),
    b(ptrAboveBase),
    b(ptrAligned),
    b(isCyclic),
    isSafeI32(start) ? start : -1,
    fields.length,
    isSafeI32(view.length) ? view.length : -1,
  );
  if (code === 1) refuseHostCopy(`nested record copy exceeded depth ${MAX_RECORD_COPY_DEPTH}`);
  if (code === 2) refuseHostCopy(`nested record copy exceeded node bound ${MAX_RECORD_COPY_NODES}`);
  if (code === 3) return zeroCopyShape(fields);
  if (code === 4) refuseHostCopy(`record pointer ${String(ptr)} is not an aligned heap record`);
  if (code === 5) refuseHostCopy("cyclic record pointer");
  if (code === 6 || code !== 0) refuseHostCopy("short memory for nested record copy");

  visiting.add(ptr);
  const row = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const word = view[start + i];
    if (field.kind === "i32") row.push(word);
    else row.push(copyGuestRecord(view, word, field.fields, depth + 1, visiting, nodes));
  }
  visiting.delete(ptr);
  return row;
}

export function compareUtf16CodeUnits(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function hostDecOrThrow(r) {
  if (isExactTrapLabel(r)) throw new Error(r);
  return r;
}

export function createHostRuntime(observe, grants) {
  const strings = [];
  const arrays = [];
  const internArrayItems = (items) => {
    const code = wasm.hostBounds.arrayInternCode(
      isSafeI32(arrays.length) ? arrays.length : -1,
      isSafeI32(items.length) ? items.length : -1,
    );
    if (code === 1) throw new Error("Array store exceeds the host bound");
    if (code === 2) throw new Error("Array cardinality exceeds the host bound");
    if (code !== 0) throw new Error("Array store exceeds the host bound");
    const id = arrays.length;
    arrays.push(items.slice());
    return id;
  };
  const internStringValue = (s) => {
    if (typeof s !== "string") throw new Error("String intern requires a string");
    const code = wasm.hostBounds.stringInternCode(
      isSafeI32(strings.length) ? strings.length : -1,
      isSafeI32(s.length) ? s.length : -1,
    );
    if (code === 1) throw new Error("String intern exceeds the host char bound");
    if (code === 2) throw new Error("String store exceeds the host bound");
    if (code !== 0) throw new Error("String store exceeds the host bound");
    const id = strings.length;
    strings.push(s);
    return id;
  };
  const results = [];
  const options = [];
  const moneys = [];
  const decimals = [];
  const internResult = (entry) => {
    if (wasm.hostBounds.hostRecordInternVerdictK3(results.length) !== 1) {
      throw new Error("Result store exceeds the host bound");
    }
    const id = results.length;
    results.push({ tag: entry.tag, value: entry.value });
    return id;
  };
  const internOption = (entry) => {
    if (wasm.hostBounds.hostRecordInternVerdictK3(options.length) !== 1) {
      throw new Error("Option store exceeds the host bound");
    }
    const id = options.length;
    options.push({ kind: entry.kind, value: entry.value });
    return id;
  };
  const internMoney = (currency, amountStr) => {
    if (wasm.hostBounds.hostRecordInternVerdictK3(moneys.length) !== 1) {
      throw new Error("Money store exceeds the host bound");
    }
    const id = moneys.length;
    moneys.push({ currency, amountStr });
    return id;
  };
  const internDecimalValue = (text) => {
    if (wasm.hostBounds.hostRecordInternVerdictK3(decimals.length) !== 1) {
      throw new Error("Decimal store exceeds the host bound");
    }
    const id = decimals.length;
    decimals.push(text);
    return id;
  };
  let memory = null;
  const decimalAt = (h) => {
    const text = decimals[h];
    if (text === undefined) throw new Error("UnknownDecimalHandle");
    return text;
  };
  const pushDecimal = (text) => internDecimalValue(text);
  const moneyCtor = (currency, name, h) => {
    const text = strings[h];
    if (text === undefined) throw new Error("MalformedMoneyAmount");
    const minor = callByteValidator(wasm.tokenValidators, "currencyMinorUnitsCode", currency);
    if (minor < 0) throw new Error("UnknownCurrency");
    const admitted = admitMoneyAmount(text, minor);
    if (!admitted.ok) throw new Error(admitted.trap);
    const id = internMoney(currency, admitted.amount);
    return tap(name, [h], id);
  };
  let recordBump = WAT_HEAP_BASE;
  let rangeFuel = UNBOUND_GUEST_WORDS;
  const outputSink = (s) => {
    if (observe?.onOutput) observe.onOutput(s);
    else console.log(s);
  };
  const tap = (name, args, ret) => {
    observe?.onHostCall?.(name, args, ret);
    return ret;
  };
  const admittedString = (handle) => {
    const value = strings[handle];
    if (value === undefined) throw new Error(`unknown string handle ${handle} (fail-closed)`);
    return value;
  };
  const optionEntry = (handle) => {
    if (handle === -1) throw new Error("cannot read Option payload from None (fail-closed)");
    const entry = options[handle];
    if (entry === undefined || !Number.isInteger(handle) || handle < 0) {
      throw new Error(`unknown Option handle ${handle} (fail-closed)`);
    }
    return entry;
  };
  const typedOptionEntry = (handle, kind) => {
    const entry = optionEntry(handle);
    if (entry.kind !== kind) {
      throw new Error(`Float64 Option payload kind mismatch: expected ${kind}, got ${entry.kind}`);
    }
    return entry;
  };

  const host = {
    __array_create: () => {
      const id = internArrayItems([]);
      return tap("__array_create", [], id);
    },
    __array_append: (id, item) => {
      const arr = Number.isInteger(id) ? arrays[id] : undefined;
      const code = wasm.hostBounds.arrayAppendCode(
        isSafeI32(id) ? id : -1,
        arrays.length,
        arr !== undefined ? arr.length : 0,
      );
      if (code === 1 || arr === undefined) {
        throw new Error(`unknown array handle ${id} (fail-closed)`);
      }
      if (code === 2 || code !== 0) {
        throw new Error("Array cardinality exceeds the host bound");
      }
      arr.push(item);
      return tap("__array_append", [id, item], id);
    },
    __str_char_at: (strHandle, idx) => {
      const cps = [...(strings[strHandle] ?? "")];
      const code = idx >= 0 && idx < cps.length ? (cps[idx].codePointAt(0) ?? -1) : -1;
      return tap("__str_char_at", [strHandle, idx], code);
    },
    __str_count: (strHandle) => {
      const n = [...(strings[strHandle] ?? "")].length;
      return tap("__str_count", [strHandle], n);
    },
    __int_to_str: (n) => {
      const id = internStringValue(String(n | 0));
      return tap("__int_to_str", [n], id);
    },
    __float_to_str: (n) => {
      if (!Number.isFinite(n)) throw new Error("NonFiniteFloat");
      const id = internStringValue(String(n));
      return tap("__float_to_str", [n], id);
    },
    __result_ok: (value) => {
      const id = internResult({ tag: "ok", value });
      return tap("__result_ok", [value], id);
    },
    __result_err: (value) => {
      const id = internResult({ tag: "err", value });
      return tap("__result_err", [value], id);
    },
    __result_tag: (h) => tap("__result_tag", [h], results[h]?.tag === "ok" ? 0 : 1),
    __result_value: (h) => tap("__result_value", [h], results[h]?.value ?? 0),
    __str_concat: (a, bH) => {
      const id = internStringValue((strings[a] ?? "") + (strings[bH] ?? ""));
      return tap("__str_concat", [a, bH], id);
    },
    __str_length: (h) => tap("__str_length", [h], [...(strings[h] ?? "")].length),
    __str_eq: (a, bH) => tap("__str_eq", [a, bH], (strings[a] ?? "") === (strings[bH] ?? "") ? 1 : 0),
    __str_compare: (a, bH) => tap(
      "__str_compare",
      [a, bH],
      compareUtf16CodeUnits(admittedString(a), admittedString(bH)),
    ),
    __str_starts_with: (h, p) => tap("__str_starts_with", [h, p], (strings[h] ?? "").startsWith(strings[p] ?? "") ? 1 : 0),
    __str_ends_with: (h, p) => tap("__str_ends_with", [h, p], (strings[h] ?? "").endsWith(strings[p] ?? "") ? 1 : 0),
    __str_contains: (h, p) => tap("__str_contains", [h, p], (strings[h] ?? "").includes(strings[p] ?? "") ? 1 : 0),
    __str_index_of: (h, p) => tap("__str_index_of", [h, p], (strings[h] ?? "").indexOf(strings[p] ?? "")),
    __str_to_lower: (h) => { const id = internStringValue((strings[h] ?? "").toLowerCase()); return tap("__str_to_lower", [h], id); },
    __str_to_upper: (h) => { const id = internStringValue((strings[h] ?? "").toUpperCase()); return tap("__str_to_upper", [h], id); },
    __str_trim: (h) => { const id = internStringValue((strings[h] ?? "").trim()); return tap("__str_trim", [h], id); },
    __str_slice: (h, start, end) => { const id = internStringValue((strings[h] ?? "").slice(start, end)); return tap("__str_slice", [h, start, end], id); },
    __char_to_upper: (code) => tap("__char_to_upper", [code], code >= 0 ? (String.fromCodePoint(code).toUpperCase().codePointAt(0) ?? code) : code),
    __char_to_lower: (code) => tap("__char_to_lower", [code], code >= 0 ? (String.fromCodePoint(code).toLowerCase().codePointAt(0) ?? code) : code),
    __str_to_int: (h) => {
      const n = parseInt(strings[h] ?? "", 10);
      return tap("__str_to_int", [h], Number.isNaN(n) ? -1 : n);
    },
    __str_to_int_option_v2: (h) => {
      const n = parseInt(strings[h] ?? "", 10);
      const option = Number.isNaN(n) ? -1 : internOption({ kind: "i32", value: n | 0 });
      return tap("__str_to_int_option_v2", [h], option);
    },
    __char_from_code: (code) => {
      String.fromCodePoint(code);
      return tap("__char_from_code", [code], code);
    },
    __char_is_letter: (code) =>
      tap("__char_is_letter", [code], code >= 0 && /\p{L}/u.test(String.fromCodePoint(code)) ? 1 : 0),
    __char_is_digit: (code) =>
      tap("__char_is_digit", [code], code >= 48 && code <= 57 ? 1 : 0),
    __char_is_upper: (code) => {
      if (code < 0) return tap("__char_is_upper", [code], 0);
      const ch = String.fromCodePoint(code);
      return tap("__char_is_upper", [code], ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? 1 : 0);
    },
    __char_is_lower: (code) => {
      if (code < 0) return tap("__char_is_lower", [code], 0);
      const ch = String.fromCodePoint(code);
      return tap("__char_is_lower", [code], ch === ch.toLowerCase() && ch !== ch.toUpperCase() ? 1 : 0);
    },
    __char_is_whitespace: (code) =>
      tap("__char_is_whitespace", [code], code >= 0 && /\s/.test(String.fromCodePoint(code)) ? 1 : 0),
    __char_to_string: (code) => {
      const id = internStringValue(code >= 0 ? String.fromCodePoint(code) : "");
      return tap("__char_to_string", [code], id);
    },
    __array_get: (id, i) => {
      const a = arrays[id] ?? [];
      return tap("__array_get", [id, i], i >= 0 && i < a.length ? a[i] : -1);
    },
    __array_length: (id) => tap("__array_length", [id], (arrays[id] ?? []).length),
    __array_contains: (id, x) => tap("__array_contains", [id, x], (arrays[id] ?? []).includes(x) ? 1 : 0),
    __array_contains_str: (id, sh) => {
      const needle = strings[sh] ?? "";
      const found = (arrays[id] ?? []).some((h) => (strings[h] ?? "") === needle) ? 1 : 0;
      return tap("__array_contains_str", [id, sh], found);
    },
    __array_first: (id) => { const a = arrays[id] ?? []; return tap("__array_first", [id], a.length > 0 ? a[0] : -1); },
    __array_last: (id) => { const a = arrays[id] ?? []; return tap("__array_last", [id], a.length > 0 ? a[a.length - 1] : -1); },
    __array_get_option_v2: (id, i) => {
      const a = arrays[id] ?? [];
      const option = i >= 0 && i < a.length ? internOption({ kind: "i32", value: a[i] | 0 }) : -1;
      return tap("__array_get_option_v2", [id, i], option);
    },
    __array_first_option_v2: (id) => {
      const a = arrays[id] ?? [];
      const option = a.length > 0 ? internOption({ kind: "i32", value: a[0] | 0 }) : -1;
      return tap("__array_first_option_v2", [id], option);
    },
    __array_last_option_v2: (id) => {
      const a = arrays[id] ?? [];
      const option = a.length > 0 ? internOption({ kind: "i32", value: a[a.length - 1] | 0 }) : -1;
      return tap("__array_last_option_v2", [id], option);
    },
    __str_char_at_option_v2: (strHandle, idx) => {
      const cps = [...(strings[strHandle] ?? "")];
      const code = idx >= 0 && idx < cps.length ? (cps[idx].codePointAt(0) ?? -1) : -1;
      const option = code >= 0 ? internOption({ kind: "i32", value: code | 0 }) : -1;
      return tap("__str_char_at_option_v2", [strHandle, idx], option);
    },
    __unwrap_or: (opt, def) => tap("__unwrap_or", [opt, def], opt >= 0 ? opt : def),
    __option_some: (x) => tap("__option_some", [x], x),
    __option_none: () => tap("__option_none", [], -1),
    __unwrap_or_v2: (opt, def) => tap("__unwrap_or_v2", [opt, def], opt === -1 ? def : typedOptionEntry(opt, "i32").value),
    __option_some_v2: (x) => {
      const handle = internOption({ kind: "i32", value: x | 0 });
      return tap("__option_some_v2", [x], handle);
    },
    __option_none_v2: () => tap("__option_none_v2", [], -1),
    __option_is_some_v2: (opt) => tap("__option_is_some_v2", [opt], opt === -1 ? 0 : (optionEntry(opt), 1)),
    __option_is_none_v2: (opt) => tap("__option_is_none_v2", [opt], opt === -1 ? 1 : (optionEntry(opt), 0)),
    __option_value_v2: (opt) => tap("__option_value_v2", [opt], typedOptionEntry(opt, "i32").value),
    __option_some_f64_v2: (x) => {
      if (!Number.isFinite(x)) throw new Error("NonFiniteFloat");
      const handle = internOption({ kind: "f64", value: x });
      return tap("__option_some_f64_v2", [x], handle);
    },
    __option_value_f64_v2: (opt) => tap("__option_value_f64_v2", [opt], typedOptionEntry(opt, "f64").value),
    __unwrap_or_f64_v2: (opt, def) => {
      if (!Number.isFinite(def)) throw new Error("NonFiniteFloat");
      return tap("__unwrap_or_f64_v2", [opt, def], opt === -1 ? def : typedOptionEntry(opt, "f64").value);
    },
    __money_gbp: (h) => moneyCtor("GBP", "__money_gbp", h),
    __money_eur: (h) => moneyCtor("EUR", "__money_eur", h),
    __money_usd: (h) => moneyCtor("USD", "__money_usd", h),
    __money_chf: (h) => moneyCtor("CHF", "__money_chf", h),
    __money_jpy: (h) => moneyCtor("JPY", "__money_jpy", h),
    __money_cad: (h) => moneyCtor("CAD", "__money_cad", h),
    __money_aud: (h) => moneyCtor("AUD", "__money_aud", h),
    __money_nzd: (h) => moneyCtor("NZD", "__money_nzd", h),
    __money_sgd: (h) => moneyCtor("SGD", "__money_sgd", h),
    __money_hkd: (h) => moneyCtor("HKD", "__money_hkd", h),
    __print: (h) => { outputSink(strings[h] ?? ""); return tap("__print", [h], 0); },
    __println: (h) => { outputSink((strings[h] ?? "") + "\n"); return tap("__println", [h], 0); },
    __redact: (h) => tap("__redact", [h], -2),
    __range: (lo, hi) => {
      const from = lo | 0;
      const to = hi | 0;
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
        throw new Error("Array.range: bounds are not a finite progressing interval");
      }
      const isEmpty = to <= from;
      const count = isEmpty ? 0 : (to - from);
      const guestWords = memory !== null
        ? Math.floor(memory.buffer.byteLength / 4)
        : UNBOUND_GUEST_WORDS;
      const code = wasm.hostBounds.rangeBudgetCode(
        arrays.length,
        b(isEmpty),
        BigInt(count),
        BigInt(guestWords),
        BigInt(rangeFuel),
      );
      if (code === 1) throw new Error("Array store exceeds the host bound");
      if (code === 5) {
        const id = internArrayItems([]);
        return tap("__range", [lo, hi], id);
      }
      if (code === 2) throw new Error("Array.range: cardinality exceeds the host bound");
      if (code === 3) throw new Error("Array.range: cardinality exceeds guest memory");
      if (code === 4) throw new Error("Array.range: fuel exhausted");
      if (code !== 0) throw new Error("Array.range: cardinality exceeds the host bound");
      const items = [];
      for (let i = from; i < to; i++) items.push(i);
      const id = internArrayItems(items);
      rangeFuel -= count;
      return tap("__range", [lo, hi], id);
    },
    __decimal_from_str: (h) => {
      const text = strings[h];
      if (text === undefined) throw new Error("MalformedDecimal");
      const parsed = parseDec(text);
      if (!parsed.ok) throw new Error(parsed.trap);
      const id = internDecimalValue(text);
      return tap("__decimal_from_str", [h], id);
    },
    __decimal_to_str: (h) => {
      const text = decimalAt(h);
      const id = internStringValue(text);
      return tap("__decimal_to_str", [h], id);
    },
    __decimal_add: (a, bH) =>
      tap("__decimal_add", [a, bH], pushDecimal(hostDecOrThrow(decAdd(decimalAt(a), decimalAt(bH))))),
    __decimal_sub: (a, bH) =>
      tap("__decimal_sub", [a, bH], pushDecimal(hostDecOrThrow(decSub(decimalAt(a), decimalAt(bH))))),
    __decimal_mul: (a, bH) =>
      tap("__decimal_mul", [a, bH], pushDecimal(hostDecOrThrow(decMul(decimalAt(a), decimalAt(bH))))),
    __decimal_neg: (h) =>
      tap("__decimal_neg", [h], pushDecimal(hostDecOrThrow(decNeg(decimalAt(h))))),
    __decimal_compare: (a, bH) => {
      const cmp = decCompare(decimalAt(a), decimalAt(bH));
      if (typeof cmp !== "number") throw new Error(cmp);
      return tap("__decimal_compare", [a, bH], cmp);
    },
    __decimal_div: (a, bH, scale, modeHandle) => {
      const mode = strings[modeHandle];
      if (mode === undefined) throw new Error("MissingRoundMode");
      const r = hostDecOrThrow(decDiv(decimalAt(a), decimalAt(bH), scale, mode));
      return tap("__decimal_div", [a, bH, scale, modeHandle], pushDecimal(r));
    },
    __decimal_rem: (a, bH) =>
      tap("__decimal_rem", [a, bH], pushDecimal(hostDecOrThrow(decRem(decimalAt(a), decimalAt(bH))))),
    __decimal_from_int: (n) =>
      tap("__decimal_from_int", [n], pushDecimal(hostDecOrThrow(decFromInt(n)))),
  };

  const grantAbiByName = new Map(WASM_EFFECT_GRANT_ABI.map((entry) => [entry.name, entry]));
  for (const [effect, fn] of Object.entries(grants?.effectHandlers ?? {})) {
    const allowedK3 = callByteValidator(wasm.tokenValidators, "isEffectGrantNameK3", effect);
    const abi = allowedK3 === 1 ? grantAbiByName.get(effect) : undefined;
    if (!abi) {
      throw makeEffectGrantDiag(`effect grant '${effect}' is not in the closed non-secret WASM effect-grant ABI [${[...grantAbiByName.keys()].join(", ")}]`);
    }
    if (typeof fn !== "function") {
      throw makeEffectGrantDiag(`effect grant '${effect}' handler is not a function`);
    }
    if (Object.prototype.hasOwnProperty.call(host, effect)) continue;
    host[effect] = typeEffectGrantHandler(abi, (a, bArg) => tap(effect, [a, bArg], fn(a, bArg)));
  }

  const runtime = {
    imports: Object.freeze({ host: Object.freeze(host) }),
    internString(s) {
      return internStringValue(s);
    },
    seedString(handle, s) {
      if (typeof s !== "string") throw new Error("String intern requires a string");
      const code = wasm.hostBounds.stringSeedCode(
        isSafeI32(handle) ? handle : -1,
        isSafeI32(s.length) ? s.length : -1,
      );
      if (code === 1) throw new Error(`unknown string handle ${handle} (fail-closed)`);
      if (code === 2) throw new Error("String intern exceeds the host char bound");
      if (code !== 0) throw new Error(`unknown string handle ${handle} (fail-closed)`);
      while (strings.length < handle) strings.push("");
      if (handle === strings.length) strings.push(s);
      else strings[handle] = s;
    },
    readString(handle) { return strings[handle]; },
    readArray(handle) {
      const stored = arrays[handle];
      return stored === undefined ? undefined : Object.freeze(stored.slice());
    },
    readResult(handle) {
      const stored = results[handle];
      return stored === undefined ? undefined : { tag: stored.tag, value: stored.value };
    },
    readOption(handle) { return handle === -1 ? { tag: "none" } : { tag: "some", value: optionEntry(handle).value }; },
    readMoney(handle) {
      const stored = moneys[handle];
      return stored === undefined ? undefined : { currency: stored.currency, amountStr: stored.amountStr };
    },
    readDecimal(handle) { return decimals[handle]; },
    internDecimal(text) {
      const parsed = parseDec(text);
      if (!parsed.ok) throw new Error(parsed.trap);
      return internDecimalValue(text);
    },
    bindMemory(m) {
      memory = m;
      rangeFuel = Math.floor(m.buffer.byteLength / 4);
    },
    readRecordField(ptr, slot) {
      if (memory === null) throw new Error("readRecordField before bindMemory");
      return new Int32Array(memory.buffer)[(ptr >>> 2) + slot] ?? 0;
    },
    internArray(items) {
      if (items.length > MAX_WASM_ARRAY_ITEMS) {
        throw new Error("Array cardinality exceeds the host bound");
      }
      return internArrayItems(items.map((x) => x | 0));
    },
    copyArrayRecords(handle, fieldCount) {
      if (memory === null) {
        throw new Error("FUNGI-WASM-HOST-001: copyArrayRecords before bindMemory");
      }
      if (!isSafeI32(fieldCount) || fieldCount < 1 || fieldCount > MAX_COPIED_RECORD_WORDS) {
        throw new Error(`FUNGI-WASM-HOST-001: fieldCount=${String(fieldCount)}`);
      }
      const stored = arrays[handle];
      if (stored === undefined || !Number.isInteger(handle) || handle < 0) {
        throw new Error(`FUNGI-WASM-HOST-001: unknown array handle ${String(handle)}`);
      }
      const ptrs = stored.slice();
      if (wasm.hostBounds.copyArrayRecordsTotalWordsVerdictK3(ptrs.length, fieldCount) !== 1) {
        throw new Error(`FUNGI-WASM-HOST-001: copied words ${ptrs.length * fieldCount} exceed host bound`);
      }
      const view = new Int32Array(memory.buffer);
      for (const ptr of ptrs) {
        if (!Number.isSafeInteger(ptr) || ptr < WAT_HEAP_BASE || (ptr & 3) !== 0) {
          throw new Error(`FUNGI-WASM-HOST-001: record pointer ${String(ptr)} is not an aligned heap record`);
        }
        const start = ptr >>> 2;
        if (wasm.recordAbi.recordHandleVerdictK3(1, ptr, start, fieldCount, view.length) !== 1) {
          throw new Error("FUNGI-WASM-HOST-001: short memory for array-of-record copy");
        }
      }
      const out = [];
      for (const ptr of ptrs) {
        const start = ptr >>> 2;
        const fields = [];
        for (let i = 0; i < fieldCount; i++) fields.push(view[start + i]);
        out.push(fields);
      }
      return Object.freeze(out.map((row) => Object.freeze(row)));
    },
    copyArrayRecordsLayout(handle, fields) {
      if (memory === null) refuseHostCopy("copyArrayRecordsLayout before bindMemory");
      admitCopyFields(fields, 0);
      const stored = arrays[handle];
      if (stored === undefined || !Number.isInteger(handle) || handle < 0) {
        refuseHostCopy(`unknown array handle ${String(handle)}`);
      }
      const ptrs = stored.slice();
      const view = new Int32Array(memory.buffer);
      const nodes = { count: 0 };
      const out = [];
      for (const ptr of ptrs) {
        out.push(copyGuestRecord(view, ptr, fields, 0, new Set(), nodes));
      }
      return Object.freeze(out.map((row) => freezeCopyRow(row)));
    },
    allocRecord(fields) {
      const words = memory !== null ? new Int32Array(memory.buffer) : null;
      const start = recordBump >>> 2;
      const code = wasm.hostBounds.allocRecordCode(
        b(memory !== null),
        isSafeI32(fields.length) ? fields.length : -1,
        isSafeI32(start) ? start : -1,
        words !== null && isSafeI32(words.length) ? words.length : 0,
      );
      if (code === 1) throw new Error("allocRecord before bindMemory — instantiate the module first (fail-closed)");
      if (code === 2) throw new Error("allocRecord: a record must have ≥1 field (fail-closed)");
      if (code === 3 || code !== 0) {
        throw new Error("allocRecord: record staging overflowed linear memory (fail-closed)");
      }
      for (let i = 0; i < fields.length; i++) words[start + i] = fields[i] | 0;
      const ptr = recordBump;
      recordBump += fields.length * WAT_REC_FIELD_SIZE;
      return ptr;
    },
    snapshotMemory() {
      return memory === null ? null : new Uint8Array(memory.buffer.slice(0));
    },
  };
  FACTORY_HOST_RUNTIMES.add(runtime);
  return Object.freeze(runtime);
}

function snapshotWasmBytes(wasmBytes) {
  if (
    !(wasmBytes instanceof Uint8Array)
    || Object.getPrototypeOf(wasmBytes) !== Uint8Array.prototype
    || wasmBytes.buffer instanceof SharedArrayBuffer
  ) {
    throw new Error("CRITICAL_SECURITY_VIOLATION: wasm bytes are not an exclusively owned Uint8Array");
  }
  return Uint8Array.from(wasmBytes);
}

export async function admitAndInstantiate(opts) {
  const host = opts.host;
  const wasmBytes = snapshotWasmBytes(opts.wasm);
  const verdict = verifyWasm(wasmBytes, opts.attestation, opts.policy);
  if (!verdict.ok) {
    opts.observe?.onViolation?.(verdict.reason ?? "attestation failed", wasmBytes);
    throw new Error(`CRITICAL_SECURITY_VIOLATION: ${verdict.reason ?? "attestation failed"} (hash=${verdict.hash})`);
  }
  if (callTwoStringEqualK3(wasm.tokenValidators, wasmHash(wasmBytes), verdict.hash) !== 1) {
    throw new Error("CRITICAL_SECURITY_VIOLATION: admitted bytes changed before instantiate");
  }
  if (!FACTORY_HOST_RUNTIMES.has(host)) {
    const reason = "host runtime was not created by createHostRuntime";
    opts.observe?.onViolation?.(reason, wasmBytes);
    throw new Error(`CRITICAL_SECURITY_VIOLATION: ${reason} (hash=${verdict.hash})`);
  }
  let wasmResult;
  try {
    const compiled = await WebAssembly.compile(wasmBytes);
    const provided = host.imports;
    for (const imp of WebAssembly.Module.imports(compiled)) {
      const effectGrant = WASM_EFFECT_GRANT_ABI.find(
        (entry) => entry.module === imp.module && entry.name === imp.name,
      );
      const namespace = Object.prototype.hasOwnProperty.call(provided, imp.module)
        ? provided[imp.module]
        : undefined;
      const nameExists = namespace !== undefined && Object.prototype.hasOwnProperty.call(namespace, imp.name);
      const code = wasm.abiGrant.admitImportEntryCode(
        b(effectGrant !== undefined),
        b(imp.kind === "function"),
        b(namespace !== undefined),
        b(nameExists),
      );
      if (code === 1) {
        throw new WebAssembly.LinkError(
          `effect grant import kind mismatch: ${imp.module}.${imp.name} is declared ${imp.kind}, expected function`,
        );
      }
      if (code !== 0) {
        throw new WebAssembly.LinkError(
          `disallowed host import: import ${imp.module}.${imp.name} (${imp.kind}) is not provided`,
        );
      }
    }
    wasmResult = await WebAssembly.instantiate(compiled, host.imports);
  } catch (err) {
    const reason = err instanceof WebAssembly.LinkError
      ? `module import/link failed: ${err.message}`
      : `instantiation failed: ${err instanceof Error ? err.message : String(err)}`;
    opts.observe?.onViolation?.(reason, wasmBytes);
    throw new Error(`CRITICAL_SECURITY_VIOLATION: ${reason} (hash=${verdict.hash})`);
  }
  const instance = wasmResult?.instance ?? wasmResult;
  const mem = instance.exports["memory"];
  if (mem instanceof WebAssembly.Memory) host.bindMemory(mem);
  return { instance: wrapAdmittedExports(instance, opts.returnLayouts), host, hash: verdict.hash };
}

const SECRET_HELPER_EXPORTS = new Set([
  "__fungi_wipe_owned",
  "__fungi_heap_get",
  "__fungi_ret_is_heap_get",
  "__fungi_ret_words_get",
]);
const RAW_ADMITTED_INSTANCES = new WeakMap();

function wrapAdmittedExports(instance, returnLayouts) {
  const wrappedExports = Object.create(null);
  for (const [name, value] of Object.entries(instance.exports)) {
    if (typeof value === "function" && !SECRET_HELPER_EXPORTS.has(name)) {
      const layout = returnLayouts?.[name];
      wrappedExports[name] = (...args) => {
        const cleanup = createCleanupAttempt();
        try {
          const result = value(...args);
          return finalizeSecretExportResultWithAttempt(instance, result, layout, cleanup);
        } catch (err) {
          if (!cleanup.attempted) {
            try {
              wipeOwnedSecrets(instance.exports, cleanup);
            } catch (cleanupErr) {
              throw combineCleanupFailure(err, cleanupErr);
            }
          }
          throw err;
        }
      };
    } else {
      wrappedExports[name] = value;
    }
  }
  const wrapped = new Proxy(instance, {
    get(target, prop, receiver) {
      if (prop === "exports") return wrappedExports;
      return Reflect.get(target, prop, receiver);
    },
  });
  RAW_ADMITTED_INSTANCES.set(wrapped, instance);
  return wrapped;
}

function createCleanupAttempt() {
  return { attempted: false, failed: false };
}

function wipeOwnedSecrets(exports, attempt) {
  if (attempt.attempted) {
    if (attempt.failed) throw attempt.failure;
    return;
  }
  attempt.attempted = true;
  const wipe = exports["__fungi_wipe_owned"];
  if (typeof wipe !== "function") return;
  try {
    wipe();
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    const failure = new Error(`FUNGI-WASM-CLEANUP-001: owned-memory cleanup failed (${detail})`);
    Object.defineProperty(failure, "cause", { value: cause, configurable: true });
    attempt.failed = true;
    attempt.failure = failure;
    throw failure;
  }
}

function combineCleanupFailure(primary, cleanup) {
  return new AggregateError(
    [primary, cleanup],
    `FUNGI-WASM-CLEANUP-001: cleanup failed while handling ${primary instanceof Error ? primary.message : String(primary)}`,
  );
}

function refuseIncompleteSecretCopy(detail) {
  throw new Error(`FUNGI-WASM-RET-001: incomplete secret return copy (${detail})`);
}

export function finalizeSecretExportResult(instance, result, layout) {
  return finalizeSecretExportResultWithAttempt(instance, result, layout, createCleanupAttempt());
}

function finalizeSecretExportResultWithAttempt(instance, result, layout, cleanup) {
  const exports = instance.exports;
  const wipe = exports["__fungi_wipe_owned"];
  if (typeof wipe !== "function") return result;
  let finalized = result;
  let copyFailure;
  let copyFailed = false;
  try {
    const heapResult = exports["__fungi_ret_is_heap_get"];
    const resultIsHeapPointer = typeof heapResult === "function" && heapResult() === 1;
    if (
      resultIsHeapPointer
      && typeof result === "number"
      && Number.isSafeInteger(result)
      && result >= WAT_HEAP_BASE
      && (result & 3) === 0
    ) {
      const memory = exports["memory"];
      if (memory instanceof WebAssembly.Memory) {
        const view = new Int32Array(memory.buffer);
        if (layout !== undefined) {
          admitCopyFields(layout, 0);
          const copied = copyGuestRecord(view, result, layout, 0, new Set(), { count: 0 });
          finalized = freezeCopyRow(copied);
        } else {
          const start = result >>> 2;
          const wordsGet = exports["__fungi_ret_words_get"];
          const taggedWords = typeof wordsGet === "function" ? wordsGet() : 1;
          const remaining = view.length - start;
          const verdict = wasm.wasmRuntime.secretCopyVerdictK3(
            1,
            1,
            isSafeI32(taggedWords) ? taggedWords : -1,
            isSafeI32(remaining) ? remaining : -1,
          );
          if (verdict !== 1) {
            if (!Number.isSafeInteger(taggedWords) || taggedWords <= 0) {
              refuseIncompleteSecretCopy(`taggedWords=${String(taggedWords)}`);
            }
            if (taggedWords > MAX_COPIED_RECORD_WORDS) {
              refuseIncompleteSecretCopy(`taggedWords=${taggedWords} max=${MAX_COPIED_RECORD_WORDS}`);
            }
            refuseIncompleteSecretCopy(`short memory remaining=${remaining} taggedWords=${taggedWords}`);
          }
          const words = [];
          for (let i = 0; i < taggedWords; i++) words.push(view[start + i]);
          finalized = words.length === 1 ? words[0] : Object.freeze(words);
        }
      }
    }
  } catch (err) {
    copyFailed = true;
    copyFailure = err;
  }
  try {
    wipeOwnedSecrets(exports, cleanup);
  } catch (cleanupErr) {
    if (copyFailed) throw combineCleanupFailure(copyFailure, cleanupErr);
    throw cleanupErr;
  }
  if (copyFailed) throw copyFailure;
  return finalized;
}

export function invokeAdmittedExport(instance, exportName, args, layout) {
  const raw = RAW_ADMITTED_INSTANCES.get(instance) ?? instance;
  const fn = raw.exports[exportName];
  if (typeof fn !== "function") {
    return { ok: false, reason: `export '${exportName}' is not a callable function of the module` };
  }
  const cleanup = createCleanupAttempt();
  try {
    const value = fn(...args);
    return { ok: true, result: finalizeSecretExportResultWithAttempt(raw, value, layout, cleanup) };
  } catch (err) {
    if (!cleanup.attempted) {
      try {
        wipeOwnedSecrets(raw.exports, cleanup);
      } catch (cleanupErr) {
        err = combineCleanupFailure(err, cleanupErr);
      }
    }
    return {
      ok: false,
      reason: `trap during '${exportName}': ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
