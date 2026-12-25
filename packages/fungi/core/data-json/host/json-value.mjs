// json-value.mjs - Thin ESM host adapter for the bounded JSON value parser and encoder
// of @galerina/data-json. Pure lexing, token/number/escape validation, UTF-8 byte-cost
// math, taint propagation, and parse/encode resource budgets live in zero-import .fungi
// WASM modules under ../wasm/. Zero imports from packages-ts/.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
} from "./_k3.mjs";

export const jsonValueWasm = wasm.jsonValuePolicy;

export const JSON_VALUE_SCHEMA = "fungi.json.value.v1";
export const FUNGI_JSON_INVALID_TOKEN = "FUNGI-JSON-001";
export const FUNGI_JSON_BOUND = "FUNGI-JSON-002";
export const FUNGI_JSON_DUPLICATE_KEY = "FUNGI-JSON-003";
export const FUNGI_JSON_NUMBER_NOT_INT = "FUNGI-JSON-004";
export const FUNGI_JSON_ENCODE_REFUSED = "FUNGI-JSON-005";
export const FUNGI_JSON_MEMORY_POLICY = "FUNGI-JSON-006";
export const FUNGI_JSON_TRAILING = "FUNGI-JSON-007";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function diagnostic(code, message, path) {
  return {
    code,
    severity: "error",
    message,
    ...(path === undefined ? {} : { path }),
  };
}

function err(code, message, path) {
  return { ok: false, diagnostic: diagnostic(code, message, path) };
}

function encodeErr(code, message, path) {
  return { ok: false, diagnostic: diagnostic(code, message, path) };
}

function isTaintedFlag(label) {
  if (typeof label !== "string") return 0;
  return callByteValidator(wasm.tokenValidators, "isTaintedLabelK3", label) === 1 ? 1 : 0;
}

export function joinJsonTaint(left, right) {
  return wasm.jsonValuePolicy.jsonTaintJoinK3(isTaintedFlag(left), isTaintedFlag(right)) === 1
    ? "tainted"
    : "clean";
}

function isPositiveSafeInteger(value) {
  return wasm.contractPolicy.isPositiveI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function memoryDiagnostics(memory) {
  if (memory === undefined) {
    return [diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON value parse requires a bounded memory policy.", "memory")];
  }
  const diagnostics = [];
  const depthValid = b(isPositiveSafeInteger(memory.maxDepth));
  const docBytesValid = b(isPositiveSafeInteger(memory.maxDocumentBytes));
  const strBytesPresent = b(memory.maxStringBytes !== undefined);
  const strBytesValid = strBytesPresent === 1 ? b(isPositiveSafeInteger(memory.maxStringBytes)) : 1;
  const mask = wasm.contractPolicy.memoryPolicyErrorMask(
    depthValid,
    docBytesValid,
    strBytesPresent,
    strBytesValid,
  );
  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON memory policy requires a positive integer maxDepth.", "memory.maxDepth"));
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON memory policy requires a positive integer maxDocumentBytes.", "memory.maxDocumentBytes"));
  }
  if (mask < 0 || (mask & 4) !== 0) {
    diagnostics.push(diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON memory policy maxStringBytes, when set, must be a positive integer.", "memory.maxStringBytes"));
  }
  return diagnostics;
}

class ParseFailure {
  code;
  message;
  path;
  constructor(code, message, path) {
    this.code = code;
    this.message = message;
    this.path = path;
  }
}

const ESCAPE_TABLE = Object.freeze({
  1: '"',
  2: "\\",
  3: "/",
  4: "\b",
  5: "\f",
  6: "\n",
  7: "\r",
  8: "\t",
});

class Scanner {
  source;
  memory;
  taint;
  index = 0;
  nodes = 0;
  constructor(source, memory, taint) {
    this.source = source;
    this.memory = memory;
    this.taint = taint;
  }
  parse() {
    this.skipWs();
    if (this.index >= this.source.length) {
      throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON value source is empty.", "");
    }
    const value = this.parseValue(1, "");
    this.skipWs();
    if (this.index !== this.source.length) {
      throw new ParseFailure(FUNGI_JSON_TRAILING, "JSON value has trailing tokens.", "");
    }
    return value;
  }
  parseValue(depth, path) {
    if (wasm.jsonValuePolicy.parseDepthAdmissionK3(BigInt(depth), BigInt(this.memory.maxDepth)) !== 1) {
      throw new ParseFailure(FUNGI_JSON_BOUND, "JSON value exceeds maxDepth.", path);
    }
    this.nodes += 1;
    if (wasm.jsonValuePolicy.parseNodeBudgetAdmissionK3(BigInt(this.nodes), BigInt(this.memory.maxDocumentBytes)) !== 1) {
      throw new ParseFailure(FUNGI_JSON_BOUND, "JSON value exceeds node budget.", path);
    }
    this.skipWs();
    if (this.index >= this.source.length) {
      throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON value has an invalid token.", path);
    }
    const code = this.source.charCodeAt(this.index);
    const lead = code <= 255 ? wasm.tokenValidators.classifyJsonLeadByte(code) : -1;
    if (lead === 1) return this.parseLiteral(1, "null", { kind: "null", taint: this.taint }, path);
    if (lead === 2) return this.parseLiteral(2, "true", { kind: "bool", value: true, taint: this.taint }, path);
    if (lead === 3) return this.parseLiteral(3, "false", { kind: "bool", value: false, taint: this.taint }, path);
    if (lead === 4) return { kind: "string", value: this.parseString(path), taint: this.taint };
    if (lead === 5) return this.parseNumber(path);
    if (lead === 6) return this.parseArray(depth, path);
    if (lead === 7) return this.parseObject(depth, path);
    throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON value has an invalid token.", path);
  }
  parseLiteral(expectedKind, token, value, path) {
    const slice = this.source.slice(this.index, this.index + token.length);
    if (callByteValidator(wasm.tokenValidators, "validateJsonLiteralK3", slice, expectedKind) !== 1) {
      throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, `JSON value expected ${token}.`, path);
    }
    this.index += token.length;
    return value;
  }
  parseString(path) {
    this.index += 1;
    let out = "";
    while (this.index < this.source.length) {
      const ch = this.source[this.index];
      const code = ch.charCodeAt(0);
      if (code === 34) {
        this.index += 1;
        const bytes = encoder.encode(out).byteLength;
        const maxString = this.memory.maxStringBytes;
        const admitted = wasm.jsonValuePolicy.parseStringBytesAdmissionK3(
          BigInt(bytes),
          b(maxString !== undefined),
          toI64(maxString),
        );
        if (admitted !== 1) {
          throw new ParseFailure(FUNGI_JSON_BOUND, "JSON string exceeds maxStringBytes.", path);
        }
        return out;
      }
      if (code === 92) {
        this.index += 1;
        if (this.index >= this.source.length) {
          throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string has an invalid escape.", path);
        }
        const escCode = this.source.charCodeAt(this.index);
        this.index += 1;
        const escKind = escCode <= 255 ? wasm.tokenValidators.classifyJsonEscapeByte(escCode) : -1;
        if (escKind >= 1 && escKind <= 8) {
          out += ESCAPE_TABLE[escKind];
        } else if (escKind === 9) {
          const hex = this.source.slice(this.index, this.index + 4);
          if (callByteValidator(wasm.tokenValidators, "isFourHexDigitsK3", hex) !== 1) {
            throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string has an invalid unicode escape.", path);
          }
          out += String.fromCharCode(Number.parseInt(hex, 16));
          this.index += 4;
        } else {
          throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string has an invalid escape.", path);
        }
        continue;
      }
      if (code <= 255 && wasm.tokenValidators.isUnescapedStringByteK3(code) !== 1) {
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string contains a control character.", path);
      }
      out += ch;
      this.index += 1;
    }
    throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string is truncated.", path);
  }
  parseNumber(path) {
    const start = this.index;
    if (this.source.charCodeAt(this.index) === 45) this.index += 1;
    const firstPos = this.index;
    if (firstPos >= this.source.length || wasm.tokenValidators.isDigitByte(this.source.charCodeAt(firstPos)) !== 1) {
      throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number is not an exact integer.", path);
    }
    if (this.source.charCodeAt(firstPos) === 48) {
      this.index += 1;
      if (this.index < this.source.length && wasm.tokenValidators.isDigitByte(this.source.charCodeAt(this.index)) === 1) {
        throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number has a leading zero.", path);
      }
    } else {
      while (this.index < this.source.length && wasm.tokenValidators.isDigitByte(this.source.charCodeAt(this.index)) === 1) {
        this.index += 1;
      }
    }
    const next = this.source[this.index];
    if (next === "." || next === "e" || next === "E") {
      throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number must be an exact integer; fractions and exponents are refused.", path);
    }
    const token = this.source.slice(start, this.index);
    if (callByteValidator(wasm.tokenValidators, "validateJsonIntegerTokenK3", token) !== 1) {
      if (token === "-0") {
        throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number -0 is refused.", path);
      }
      throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number is not a safe integer.", path);
    }
    return { kind: "int", value: Number(token), taint: this.taint };
  }
  parseArray(depth, path) {
    this.index += 1;
    this.skipWs();
    const items = [];
    if (this.source[this.index] === "]") {
      this.index += 1;
      return { kind: "array", items: Object.freeze(items), taint: this.taint };
    }
    while (true) {
      const itemPath = path === "" ? `/${items.length}` : `${path}/${items.length}`;
      items.push(this.parseValue(depth + 1, itemPath));
      this.skipWs();
      const sep = this.source[this.index];
      if (sep === "]") {
        this.index += 1;
        return { kind: "array", items: Object.freeze(items), taint: this.taint };
      }
      if (sep !== ",") {
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON array is malformed.", path);
      }
      this.index += 1;
    }
  }
  parseObject(depth, path) {
    this.index += 1;
    this.skipWs();
    const fields = [];
    const seen = new Set();
    if (this.source[this.index] === "}") {
      this.index += 1;
      return { kind: "object", fields: Object.freeze(fields), taint: this.taint };
    }
    while (true) {
      this.skipWs();
      if (this.source[this.index] !== '"') {
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object key must be a string.", path);
      }
      const name = this.parseString(path);
      if (seen.has(name)) {
        throw new ParseFailure(FUNGI_JSON_DUPLICATE_KEY, `JSON object has duplicate key "${name}".`, path);
      }
      seen.add(name);
      this.skipWs();
      if (this.source[this.index] !== ":") {
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object is missing a colon.", path);
      }
      this.index += 1;
      const childPath = path === "" ? `/${name}` : `${path}/${name}`;
      const value = this.parseValue(depth + 1, childPath);
      fields.push({ name, value });
      this.skipWs();
      const sep = this.source[this.index];
      if (sep === "}") {
        this.index += 1;
        return { kind: "object", fields: Object.freeze(fields), taint: this.taint };
      }
      if (sep !== ",") {
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object is malformed.", path);
      }
      this.index += 1;
    }
  }
  skipWs() {
    while (this.index < this.source.length) {
      const code = this.source.charCodeAt(this.index);
      if (code > 255 || wasm.tokenValidators.isJsonWhitespaceByteK3(code) !== 1) return;
      this.index += 1;
    }
  }
}

function utf8ByteLength(text) {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    let isPair = 0;
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        isPair = 1;
        i += 1;
      }
    }
    const cost = wasm.tokenValidators.utf8ByteLengthOfCodeUnit(c, isPair);
    if (cost < 0) return Number.MAX_SAFE_INTEGER;
    n += cost;
  }
  return n;
}

function documentExceedsMaxBytes(source, maxBytes) {
  if (typeof source !== "string") {
    return wasm.jsonValuePolicy.parseDocumentBytesAdmissionK3(BigInt(source.byteLength), BigInt(maxBytes)) !== 1;
  }
  const fast = wasm.jsonValuePolicy.documentFastPathClassify(BigInt(source.length), BigInt(maxBytes));
  if (fast === -1 || fast === 0) return true;
  if (fast === 1) return false;
  return wasm.jsonValuePolicy.parseDocumentBytesAdmissionK3(BigInt(utf8ByteLength(source)), BigInt(maxBytes)) !== 1;
}

function sourceText(source) {
  if (typeof source === "string") return { ok: true, text: source };
  try {
    return { ok: true, text: decoder.decode(source) };
  } catch {
    return {
      ok: false,
      diagnostic: diagnostic(FUNGI_JSON_INVALID_TOKEN, "JSON value source is not valid UTF-8."),
    };
  }
}

export function parseJsonValue(source, options) {
  const memoryErrors = memoryDiagnostics(options.memory);
  if (memoryErrors[0] !== undefined) {
    return { ok: false, diagnostic: memoryErrors[0] };
  }
  const maxBytes = options.memory.maxDocumentBytes;
  if (documentExceedsMaxBytes(source, maxBytes)) {
    return err(FUNGI_JSON_BOUND, "JSON value exceeds maxDocumentBytes.");
  }
  const decoded = sourceText(source);
  if (!decoded.ok) return decoded;
  const text = decoded.text;
  if (text.length > 0 && callByteValidator(wasm.tokenValidators, "isUtf8BomPrefixK3", text.slice(0, 1)) === 1) {
    return err(FUNGI_JSON_INVALID_TOKEN, "JSON value source must not start with a UTF-8 BOM.");
  }
  const taint = isTaintedFlag(options.taint) === 1 ? "tainted" : "clean";
  try {
    return { ok: true, value: new Scanner(text, options.memory, taint).parse() };
  } catch (caught) {
    if (caught instanceof ParseFailure) {
      return err(caught.code, caught.message, caught.path === "" ? undefined : caught.path);
    }
    return err(FUNGI_JSON_INVALID_TOKEN, "JSON value parse failed closed.");
  }
}

function takeEncodeBytes(budget, bytes) {
  if (!isSafeI64(budget.remaining) || !isSafeI64(bytes)) return false;
  const next = wasm.jsonValuePolicy.encodeByteBudgetTakeI64(BigInt(budget.remaining), BigInt(bytes));
  if (next < 0n) return false;
  budget.remaining = Number(next);
  return true;
}

function encodeString(value, budget) {
  if (
    wasm.jsonValuePolicy.encodeStringLowerBoundK3(BigInt(value.length), BigInt(budget.remaining)) !== 1 ||
    !takeEncodeBytes(budget, 2)
  ) {
    return undefined;
  }
  let out = '"';
  for (const unit of value) {
    const code = unit.charCodeAt(0);
    const isPair = b(unit.length === 2);
    const bytes = wasm.tokenValidators.encodedCharByteCost(code, isPair);
    if (bytes < 0 || !takeEncodeBytes(budget, bytes)) return undefined;
    let encoded = unit;
    if (unit === '"') encoded = '\\"';
    else if (unit === "\\") encoded = "\\\\";
    else if (unit === "\b") encoded = "\\b";
    else if (unit === "\f") encoded = "\\f";
    else if (unit === "\n") encoded = "\\n";
    else if (unit === "\r") encoded = "\\r";
    else if (unit === "\t") encoded = "\\t";
    else if (code < 0x20) encoded = `\\u${code.toString(16).padStart(4, "0")}`;
    out += encoded;
  }
  return `${out}"`;
}

const MAX_ENCODE_BYTES = wasm.jsonValuePolicy.maxEncodeBytes();

function encodeNode(value, path, depth, budget) {
  if (wasm.jsonValuePolicy.encodeDepthAdmissionK3(BigInt(depth)) !== 1) {
    return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode nesting exceeds the host bound.", path);
  }
  budget.nodes += 1;
  if (wasm.jsonValuePolicy.encodeNodeAdmissionK3(BigInt(budget.nodes)) !== 1) {
    return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode node count exceeds the host bound.", path);
  }
  const boundError = () => encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode output exceeds the host bound.", path);
  const scalar = (text) => (takeEncodeBytes(budget, text.length) ? { text, taint: value.taint } : boundError());
  const kindCode = typeof value.kind === "string"
    ? callByteValidator(wasm.tokenValidators, "classifyJsonValueKindCode", value.kind)
    : -1;
  switch (kindCode) {
    case 1:
      return scalar("null");
    case 2:
      return scalar(value.value ? "true" : "false");
    case 3: {
      const text = encodeString(value.value, budget);
      return text === undefined ? boundError() : { text, taint: value.taint };
    }
    case 4: {
      if (
        !isSafeI64(value.value) ||
        Object.is(value.value, -0) ||
        callByteValidator(wasm.tokenValidators, "validateJsonIntegerTokenK3", String(value.value)) !== 1
      ) {
        return encodeErr(FUNGI_JSON_NUMBER_NOT_INT, "JSON int is not a safe integer.", path);
      }
      return scalar(String(value.value));
    }
    case 5: {
      if (!takeEncodeBytes(budget, 2)) return boundError();
      const parts = [];
      let taint = value.taint;
      for (const [index, item] of value.items.entries()) {
        if (index > 0 && !takeEncodeBytes(budget, 1)) return boundError();
        const childPath = path === "" ? `/${index}` : `${path}/${index}`;
        const encoded = encodeNode(item, childPath, depth + 1, budget);
        if ("ok" in encoded) return encoded;
        parts.push(encoded.text);
        taint = joinJsonTaint(taint, encoded.taint);
      }
      return { text: `[${parts.join(",")}]`, taint };
    }
    case 6: {
      if (!takeEncodeBytes(budget, 2)) return boundError();
      const seen = new Set();
      const parts = [];
      let taint = value.taint;
      for (const field of value.fields) {
        if (seen.has(field.name)) {
          return encodeErr(FUNGI_JSON_DUPLICATE_KEY, `JSON object has duplicate key "${field.name}".`, path);
        }
        seen.add(field.name);
        if (!takeEncodeBytes(budget, parts.length > 0 ? 2 : 1)) return boundError();
        const name = encodeString(field.name, budget);
        if (name === undefined) return boundError();
        const childPath = path === "" ? `/${field.name}` : `${path}/${field.name}`;
        const encoded = encodeNode(field.value, childPath, depth + 1, budget);
        if ("ok" in encoded) return encoded;
        parts.push(`${name}:${encoded.text}`);
        taint = joinJsonTaint(taint, encoded.taint);
      }
      return { text: `{${parts.join(",")}}`, taint };
    }
    default:
      return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON value kind is not in the closed set.", path);
  }
}

export function encodeJsonValue(value) {
  const budget = { remaining: MAX_ENCODE_BYTES, nodes: 0 };
  const encoded = encodeNode(value, "", 1, budget);
  if ("ok" in encoded) return encoded;
  if (wasm.jsonValuePolicy.encodeFinalOutputAdmissionK3(BigInt(encoder.encode(encoded.text).byteLength)) !== 1) {
    return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode output exceeds the host bound.", "");
  }
  return { ok: true, text: encoded.text, taint: encoded.taint };
}

export const Json = Object.freeze({
  parse: parseJsonValue,
  encode: encodeJsonValue,
});
