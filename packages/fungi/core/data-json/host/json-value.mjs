// json-value.mjs - Thin ESM host adapter for the bounded JSON value parser and encoder
// of @galerina/data-json (Product Packages Wave, Batch 2). Branch conditions are decided by the
// zero-import json_value_policy WASM conditionVerdictK3 policy. 0 imports from packages-ts/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const jsonValueWasm = loadWasm("json_value_policy");

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return jsonValueWasm.conditionVerdictK3(condition ? 1 : 0) === 1;
}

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
export function joinJsonTaint(left, right) {
    return jsonValueWasm.jsonTaintJoinK3(left === "tainted" ? 1 : 0, right === "tainted" ? 1 : 0) === 1 ? "tainted" : "clean";
}
function isPositiveSafeInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}
function memoryDiagnostics(memory) {
    if (k3if(memory === undefined)) {
        return [diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON value parse requires a bounded memory policy.", "memory")];
    }
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(memory.maxDepth))) {
        diagnostics.push(diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON memory policy requires a positive integer maxDepth.", "memory.maxDepth"));
    }
    if (k3if(!isPositiveSafeInteger(memory.maxDocumentBytes))) {
        diagnostics.push(diagnostic(FUNGI_JSON_MEMORY_POLICY, "JSON memory policy requires a positive integer maxDocumentBytes.", "memory.maxDocumentBytes"));
    }
    if (k3if(memory.maxStringBytes !== undefined && !isPositiveSafeInteger(memory.maxStringBytes))) {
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
        if (k3if(this.index >= this.source.length)) {
            throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON value source is empty.", "");
        }
        const value = this.parseValue(1, "");
        this.skipWs();
        if (k3if(this.index !== this.source.length)) {
            throw new ParseFailure(FUNGI_JSON_TRAILING, "JSON value has trailing tokens.", "");
        }
        return value;
    }
    parseValue(depth, path) {
        if (k3if(depth > this.memory.maxDepth)) {
            throw new ParseFailure(FUNGI_JSON_BOUND, "JSON value exceeds maxDepth.", path);
        }
        this.nodes += 1;
        if (k3if(this.nodes > this.memory.maxDocumentBytes)) {
            throw new ParseFailure(FUNGI_JSON_BOUND, "JSON value exceeds node budget.", path);
        }
        this.skipWs();
        const ch = this.source[this.index];
        if (k3if(ch === "n"))
            return this.parseLiteral("null", { kind: "null", taint: this.taint }, path);
        if (k3if(ch === "t"))
            return this.parseLiteral("true", { kind: "bool", value: true, taint: this.taint }, path);
        if (k3if(ch === "f"))
            return this.parseLiteral("false", { kind: "bool", value: false, taint: this.taint }, path);
        if (k3if(ch === '"'))
            return { kind: "string", value: this.parseString(path), taint: this.taint };
        if (k3if(ch === "-"))
            return this.parseNumber(path);
        if (k3if(ch !== undefined && ch >= "0" && ch <= "9"))
            return this.parseNumber(path);
        if (k3if(ch === "["))
            return this.parseArray(depth, path);
        if (k3if(ch === "{"))
            return this.parseObject(depth, path);
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON value has an invalid token.", path);
    }
    parseLiteral(token, value, path) {
        if (k3if(this.source.slice(this.index, this.index + token.length) !== token)) {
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
            if (k3if(ch === '"')) {
                this.index += 1;
                const bytes = encoder.encode(out).byteLength;
                const maxString = this.memory.maxStringBytes;
                if (k3if(maxString !== undefined && bytes > maxString)) {
                    throw new ParseFailure(FUNGI_JSON_BOUND, "JSON string exceeds maxStringBytes.", path);
                }
                return out;
            }
            if (k3if(ch === "\\")) {
                this.index += 1;
                const escaped = this.source[this.index];
                this.index += 1;
                if (k3if(escaped === '"'))
                    out += '"';
                else if (k3if(escaped === "\\"))
                    out += "\\";
                else if (k3if(escaped === "/"))
                    out += "/";
                else if (k3if(escaped === "b"))
                    out += "\b";
                else if (k3if(escaped === "f"))
                    out += "\f";
                else if (k3if(escaped === "n"))
                    out += "\n";
                else if (k3if(escaped === "r"))
                    out += "\r";
                else if (k3if(escaped === "t"))
                    out += "\t";
                else if (k3if(escaped === "u")) {
                    const hex = this.source.slice(this.index, this.index + 4);
                    if (k3if(!/^[0-9a-fA-F]{4}$/u.test(hex))) {
                        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string has an invalid unicode escape.", path);
                    }
                    out += String.fromCharCode(Number.parseInt(hex, 16));
                    this.index += 4;
                }
                else {
                    throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string has an invalid escape.", path);
                }
                continue;
            }
            if (k3if(ch === undefined || ch.charCodeAt(0) < 0x20)) {
                throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string contains a control character.", path);
            }
            out += ch;
            this.index += 1;
        }
        throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON string is truncated.", path);
    }
    parseNumber(path) {
        const start = this.index;
        if (k3if(this.source[this.index] === "-"))
            this.index += 1;
        const first = this.source[this.index];
        if (k3if(first === undefined || first < "0" || first > "9")) {
            throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number is not an exact integer.", path);
        }
        if (k3if(first === "0")) {
            this.index += 1;
            const next = this.source[this.index];
            if (k3if(next !== undefined && next >= "0" && next <= "9")) {
                throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number has a leading zero.", path);
            }
        }
        else {
            while (this.index < this.source.length) {
                const digit = this.source[this.index];
                if (k3if(digit === undefined || digit < "0" || digit > "9"))
                    break;
                this.index += 1;
            }
        }
        const next = this.source[this.index];
        if (k3if(next === "." || next === "e" || next === "E")) {
            throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number must be an exact integer; fractions and exponents are refused.", path);
        }
        const token = this.source.slice(start, this.index);
        if (k3if(token === "-0")) {
            throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number -0 is refused.", path);
        }
        const value = Number(token);
        if (k3if(!Number.isSafeInteger(value) || Object.is(value, -0))) {
            throw new ParseFailure(FUNGI_JSON_NUMBER_NOT_INT, "JSON number is not a safe integer.", path);
        }
        return { kind: "int", value, taint: this.taint };
    }
    parseArray(depth, path) {
        this.index += 1;
        this.skipWs();
        const items = [];
        if (k3if(this.source[this.index] === "]")) {
            this.index += 1;
            return { kind: "array", items: Object.freeze(items), taint: this.taint };
        }
        while (true) {
            const itemPath = path === "" ? `/${items.length}` : `${path}/${items.length}`;
            items.push(this.parseValue(depth + 1, itemPath));
            this.skipWs();
            const sep = this.source[this.index];
            if (k3if(sep === "]")) {
                this.index += 1;
                return { kind: "array", items: Object.freeze(items), taint: this.taint };
            }
            if (k3if(sep !== ",")) {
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
        if (k3if(this.source[this.index] === "}")) {
            this.index += 1;
            return { kind: "object", fields: Object.freeze(fields), taint: this.taint };
        }
        while (true) {
            this.skipWs();
            if (k3if(this.source[this.index] !== '"')) {
                throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object key must be a string.", path);
            }
            const name = this.parseString(path);
            if (k3if(seen.has(name))) {
                throw new ParseFailure(FUNGI_JSON_DUPLICATE_KEY, `JSON object has duplicate key "${name}".`, path);
            }
            seen.add(name);
            this.skipWs();
            if (k3if(this.source[this.index] !== ":")) {
                throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object is missing a colon.", path);
            }
            this.index += 1;
            const childPath = path === "" ? `/${name}` : `${path}/${name}`;
            const value = this.parseValue(depth + 1, childPath);
            fields.push({ name, value });
            this.skipWs();
            const sep = this.source[this.index];
            if (k3if(sep === "}")) {
                this.index += 1;
                return { kind: "object", fields: Object.freeze(fields), taint: this.taint };
            }
            if (k3if(sep !== ",")) {
                throw new ParseFailure(FUNGI_JSON_INVALID_TOKEN, "JSON object is malformed.", path);
            }
            this.index += 1;
        }
    }
    skipWs() {
        while (this.index < this.source.length) {
            const ch = this.source[this.index];
            if (k3if(ch !== " " && ch !== "\t" && ch !== "\n" && ch !== "\r"))
                return;
            this.index += 1;
        }
    }
}
function utf8ByteLength(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (k3if(c <= 0x7f))
            n += 1;
        else if (k3if(c <= 0x7ff))
            n += 2;
        else if (k3if(c >= 0xd800 && c <= 0xdbff)) {
            const next = text.charCodeAt(i + 1);
            if (k3if(next >= 0xdc00 && next <= 0xdfff)) {
                n += 4;
                i += 1;
            }
            else {
                n += 3;
            }
        }
        else if (k3if(c >= 0xdc00 && c <= 0xdfff)) {
            n += 3;
        }
        else {
            n += 3;
        }
    }
    return n;
}
function documentExceedsMaxBytes(source, maxBytes) {
    if (k3if(typeof source !== "string"))
        return source.byteLength > maxBytes;
    if (k3if(source.length > maxBytes))
        return true;
    if (k3if(source.length * 3 <= maxBytes))
        return false;
    return utf8ByteLength(source) > maxBytes;
}
function sourceText(source) {
    if (k3if(typeof source === "string"))
        return { ok: true, text: source };
    try {
        return { ok: true, text: decoder.decode(source) };
    }
    catch {
        return {
            ok: false,
            diagnostic: diagnostic(FUNGI_JSON_INVALID_TOKEN, "JSON value source is not valid UTF-8."),
        };
    }
}
export function parseJsonValue(source, options) {
    const memoryErrors = memoryDiagnostics(options.memory);
    if (k3if(memoryErrors[0] !== undefined)) {
        return { ok: false, diagnostic: memoryErrors[0] };
    }
    const maxBytes = options.memory.maxDocumentBytes;
    if (k3if(documentExceedsMaxBytes(source, maxBytes))) {
        return err(FUNGI_JSON_BOUND, "JSON value exceeds maxDocumentBytes.");
    }
    const decoded = sourceText(source);
    if (k3if(!decoded.ok))
        return decoded;
    const text = decoded.text;
    if (k3if(text.charCodeAt(0) === 0xFEFF)) {
        return err(FUNGI_JSON_INVALID_TOKEN, "JSON value source must not start with a UTF-8 BOM.");
    }
    const taint = options.taint === "tainted" ? "tainted" : "clean";
    try {
        return { ok: true, value: new Scanner(text, options.memory, taint).parse() };
    }
    catch (caught) {
        if (k3if(caught instanceof ParseFailure)) {
            return err(caught.code, caught.message, caught.path === "" ? undefined : caught.path);
        }
        return err(FUNGI_JSON_INVALID_TOKEN, "JSON value parse failed closed.");
    }
}
function takeEncodeBytes(budget, bytes) {
    if (k3if(bytes > budget.remaining))
        return false;
    budget.remaining -= bytes;
    return true;
}
function encodeString(value, budget) {
    // UTF-16 length is only a lower bound. Refuse before copying even that much.
    if (k3if(value.length + 2 > budget.remaining || !takeEncodeBytes(budget, 2)))
        return undefined;
    let out = "\"";
    for (const unit of value) {
        const code = unit.charCodeAt(0);
        let encoded = unit;
        if (k3if(unit === "\""))
            encoded = "\\\"";
        else if (k3if(unit === "\\"))
            encoded = "\\\\";
        else if (k3if(unit === "\b"))
            encoded = "\\b";
        else if (k3if(unit === "\f"))
            encoded = "\\f";
        else if (k3if(unit === "\n"))
            encoded = "\\n";
        else if (k3if(unit === "\r"))
            encoded = "\\r";
        else if (k3if(unit === "\t"))
            encoded = "\\t";
        else if (k3if(code < 0x20))
            encoded = `\\u${code.toString(16).padStart(4, "0")}`;
        const bytes = encoded !== unit ? encoded.length
            : unit.length === 2 ? 4 : code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
        if (k3if(!takeEncodeBytes(budget, bytes)))
            return undefined;
        out += encoded;
    }
    return `${out}"`;
}
const MAX_ENCODE_DEPTH = 64;
const MAX_ENCODE_BYTES = 1_048_576;
const MAX_ENCODE_NODES = 100_000;
function encodeNode(value, path, depth, budget) {
    if (k3if(depth > MAX_ENCODE_DEPTH)) {
        return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode nesting exceeds the host bound.", path);
    }
    budget.nodes += 1;
    if (k3if(budget.nodes > MAX_ENCODE_NODES)) {
        return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode node count exceeds the host bound.", path);
    }
    const boundError = () => encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode output exceeds the host bound.", path);
    const scalar = (text) => takeEncodeBytes(budget, text.length)
        ? { text, taint: value.taint } : boundError();
    switch (value.kind) {
        case "null":
            return scalar("null");
        case "bool":
            return scalar(value.value ? "true" : "false");
        case "string": {
            const text = encodeString(value.value, budget);
            return text === undefined ? boundError() : { text, taint: value.taint };
        }
        case "int": {
            if (k3if(!Number.isSafeInteger(value.value) || Object.is(value.value, -0))) {
                return encodeErr(FUNGI_JSON_NUMBER_NOT_INT, "JSON int is not a safe integer.", path);
            }
            return scalar(String(value.value));
        }
        case "array": {
            if (k3if(!takeEncodeBytes(budget, 2)))
                return boundError();
            const parts = [];
            let taint = value.taint;
            for (const [index, item] of value.items.entries()) {
                if (k3if(index > 0 && !takeEncodeBytes(budget, 1)))
                    return boundError();
                const childPath = path === "" ? `/${index}` : `${path}/${index}`;
                const encoded = encodeNode(item, childPath, depth + 1, budget);
                if (k3if("ok" in encoded))
                    return encoded;
                parts.push(encoded.text);
                taint = joinJsonTaint(taint, encoded.taint);
            }
            return { text: `[${parts.join(",")}]`, taint };
        }
        case "object": {
            if (k3if(!takeEncodeBytes(budget, 2)))
                return boundError();
            const seen = new Set();
            const parts = [];
            let taint = value.taint;
            for (const field of value.fields) {
                if (k3if(seen.has(field.name))) {
                    return encodeErr(FUNGI_JSON_DUPLICATE_KEY, `JSON object has duplicate key "${field.name}".`, path);
                }
                seen.add(field.name);
                if (k3if(!takeEncodeBytes(budget, parts.length > 0 ? 2 : 1)))
                    return boundError();
                const name = encodeString(field.name, budget);
                if (k3if(name === undefined))
                    return boundError();
                const childPath = path === "" ? `/${field.name}` : `${path}/${field.name}`;
                const encoded = encodeNode(field.value, childPath, depth + 1, budget);
                if (k3if("ok" in encoded))
                    return encoded;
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
    if (k3if("ok" in encoded))
        return encoded;
    if (k3if(encoder.encode(encoded.text).byteLength > MAX_ENCODE_BYTES)) {
        return encodeErr(FUNGI_JSON_ENCODE_REFUSED, "JSON encode output exceeds the host bound.", "");
    }
    return { ok: true, text: encoded.text, taint: encoded.taint };
}
export const Json = Object.freeze({
    parse: parseJsonValue,
    encode: encodeJsonValue,
});
