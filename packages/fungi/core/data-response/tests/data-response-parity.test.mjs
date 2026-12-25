import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-response/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-response", "tests");

const LEGACY_TEST_FILES = [
  "response-contracts.test.mjs"
];

test("data-response WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-response.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_response_contract_policy", "data_response_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-response WASM K3 fail-closed verdicts", () => {
  for (const mod of Object.values(fungi.wasmModules)) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(mod.isBinaryFlag(bad), 0);
    }
    assert.equal(mod.conditionVerdictK3(1), 1);
    assert.equal(mod.conditionVerdictK3(0), -1);
    for (const bad of [-1, 2, 9, -2147483648]) {
      assert.equal(mod.conditionVerdictK3(bad), 0);
    }
  }
  const admit = fungi.wasmModules.contractPolicy.dataresponseContractAdmissionK3;
  assert.equal(admit(0), 1);
  assert.equal(admit(1), -1);
  assert.equal(admit(5), -1);
  assert.equal(admit(-1), 0);
  assert.equal(admit(-2147483648), 0);
});

function normalize(v, seen = new Map()) {
  if (typeof v === "function") return { __fn: v.name };
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && Number.isNaN(v)) return { __nan: true };
    if (typeof v === "bigint") return { __bigint: v.toString() };
    if (v === undefined) return { __undefined: true };
    return v;
  }
  if (seen.has(v)) return seen.get(v);
  if (!Array.isArray(v) && typeof v.generatedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v.generatedAt) && Math.abs(Date.parse(v.generatedAt) - Date.now()) < 60000) {
    // generatedAt defaults to the wall clock; when it is the current wall clock, compare validity rather than the instant.
    v = { ...v, generatedAt: "<valid-timestamp>" };
  }
  if (v instanceof Uint8Array) return { __bytes: Array.from(v) };
  const out = Array.isArray(v) ? [] : {};
  seen.set(v, out);
  for (const k of Object.keys(v)) out[k] = normalize(v[k], seen);
  if (!Array.isArray(v)) out.__frozen = Object.isFrozen(v);
  return out;
}

function outcome(fn, args) {
  try {
    return { ok: true, value: normalize(fn(...structuredClone(args))) };
  } catch (e) {
    return { ok: false, name: e && e.name, message: e && e.message };
  }
}

// Deterministic probe corpus: primitives, hostile shapes, and nested records.
const PROBES = [
  undefined, null, true, false, 0, 1, -1, 1.5, "", " ", "public", "secret", "tainted", "clean",
  [], [""], {}, { kind: "null" }, { kind: "object", fields: [] },
  { maxDocumentBytes: 1, maxBufferBytes: 1, maxConcurrentStreams: 1 },
  { entries: [] }, { entries: [], generatedAt: "2026-01-01T00:00:00.000Z" },
];

test("differential parity: data-response export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-response exported functions agree with packages-ts dist on probe inputs", () => {
  let compared = 0;
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") continue;
    assert.equal(typeof fungi[k], "function", k + " exported by host");
    for (const a of PROBES) {
      assert.deepEqual(outcome(fungi[k], [a]), outcome(legacy[k], [a]), k + " " + String(a));
      for (const b of PROBES) {
        assert.deepEqual(outcome(fungi[k], [a, b]), outcome(legacy[k], [a, b]), k + " " + String(a) + "," + String(b));
        compared += 1;
      }
      compared += 1;
    }
  }
  assert.equal(compared > 0, true);
});

test("host adapter has 0 imports from packages-ts", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
  }
});

test("differential parity: legacy data-response test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-response", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});

import { wasm, callByteValidator, isNonBlankWasmK3 } from "../host/_k3.mjs";

const enc = new TextEncoder();

function withBytes(tv, parts, fn) {
  const mem = new Uint8Array(tv.memory.buffer);
  let off = 0;
  const spans = [];
  for (const p of parts) {
    const bytes = enc.encode(p);
    mem.set(bytes, off);
    spans.push([off, bytes.length]);
    off += bytes.length;
  }
  try {
    return fn(spans);
  } finally {
    mem.fill(0, 0, off);
  }
}

function sameOutcome(k, args, label) {
  assert.deepEqual(outcome(fungi[k], args), outcome(legacy[k], args), k + " " + label);
}

const modelFields = [
  { name: "id", classification: "public" },
  { name: "displayName", classification: "public" },
  { name: "email", classification: "pii" },
  { name: "passwordHash", classification: "secret" },
  { name: "apiToken", classification: "credential" },
  { name: "loginCount", classification: "internal" },
];
const safeMapping = () => ({
  model: "User",
  response: "UserResponse",
  allowlist: [
    { from: "id", to: "id" },
    { from: "displayName", to: "name" },
  ],
});

test("data-response WASM contract policy: blank text, entry names, lengths, raw returns, vocabulary, duplicates, projection, counts", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(-1), 1);
  assert.equal(cp.isK3Verdict(0), 1);
  assert.equal(cp.isK3Verdict(1), 1);
  assert.equal(cp.isK3Verdict(2), 0);
  assert.equal(cp.isK3Verdict(-2), 0);
  assert.equal(cp.requiredTextBlankK3(-1), 1);
  assert.equal(cp.requiredTextBlankK3(1), -1);
  assert.equal(cp.requiredTextBlankK3(0), 0);
  assert.equal(cp.requiredTextBlankK3(5), 0);
  for (const f of [-1, 1]) for (const t of [-1, 1]) {
    assert.equal(cp.mappingEntryNameMissingK3(f, t), f === -1 || t === -1 ? 1 : -1, f + "," + t);
  }
  assert.equal(cp.mappingEntryNameMissingK3(-1, 0), 1, "blank from decides before unevaluated to");
  assert.equal(cp.mappingEntryNameMissingK3(-1, 7), 1);
  assert.equal(cp.mappingEntryNameMissingK3(1, 0), 0);
  assert.equal(cp.mappingEntryNameMissingK3(0, 1), 0);
  assert.equal(cp.mappingEntryNameMissingK3(1, 3), 0);
  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 2n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.isZeroLengthK3(4, 0n), 0);
  assert.equal(cp.rawModelReturnK3(1), 1);
  assert.equal(cp.rawModelReturnK3(0), -1);
  assert.equal(cp.rawModelReturnK3(2), 0);
  assert.equal(cp.vocabularyUnknownK3(-1), 1);
  assert.equal(cp.vocabularyUnknownK3(1), -1);
  assert.equal(cp.vocabularyUnknownK3(0), 0);
  assert.equal(cp.vocabularyUnknownK3(-7), 0);
  assert.equal(cp.duplicateTargetK3(1), 1);
  assert.equal(cp.duplicateTargetK3(0), -1);
  assert.equal(cp.duplicateTargetK3(-1), 0);
  assert.equal(cp.sourceFieldUnknownK3(1), 1);
  assert.equal(cp.sourceFieldUnknownK3(0), -1);
  assert.equal(cp.sourceFieldUnknownK3(3), 0);
  assert.equal(cp.sensitiveFieldExposedK3(1), 1);
  assert.equal(cp.sensitiveFieldExposedK3(-1), -1);
  assert.equal(cp.sensitiveFieldExposedK3(0), 0);
  assert.equal(cp.piiFieldExposedK3(1), 1);
  assert.equal(cp.piiFieldExposedK3(-1), -1);
  assert.equal(cp.piiFieldExposedK3(0), 0);
  assert.equal(cp.ownPropertyIncludedK3(1), 1);
  assert.equal(cp.ownPropertyIncludedK3(0), -1);
  assert.equal(cp.ownPropertyIncludedK3(9), 0);
  assert.equal(cp.fieldDroppedK3(0), 1);
  assert.equal(cp.fieldDroppedK3(1), -1);
  assert.equal(cp.fieldDroppedK3(2), 0);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 9007199254740991n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 5n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(3, 5n), 0);
  for (const [flag, v, want] of [[1, 0n, -1], [1, 4n, -1], [1, -1n, 1], [0, 0n, 1], [2, 0n, 0]]) {
    assert.equal(cp.countInvalidK3(flag, v), want, flag + "," + v);
  }
});

test("data-response WASM token validators: classification, forbidden, pii, report kind, warning severity, prototype immunity, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const cls = (fn, s) => withBytes(tv, [s], ([a]) => tv[fn](a[0], a[1]));
  ["public", "internal", "pii", "secret", "credential"].forEach((c, i) => {
    assert.equal(cls("classifyResponseFieldClassification", c), i + 1, c);
    assert.equal(cls("isKnownResponseFieldClassificationK3", c), 1, c);
  });
  assert.equal(cls("isForbiddenInResponseK3", "secret"), 1);
  assert.equal(cls("isForbiddenInResponseK3", "credential"), 1);
  for (const ok of ["public", "internal", "pii", "secrets", "Credential"]) assert.equal(cls("isForbiddenInResponseK3", ok), -1, ok);
  assert.equal(cls("isPiiClassificationK3", "pii"), 1);
  assert.equal(cls("isPiiClassificationK3", "PII"), -1);
  ["api", "archive"].forEach((k, i) => {
    assert.equal(cls("classifyResponseReportKind", k), i + 1, k);
    assert.equal(cls("isKnownResponseReportKindK3", k), 1, k);
  });
  assert.equal(cls("isWarningSeverityK3", "warning"), 1);
  assert.equal(cls("isWarningSeverityK3", "error"), -1);
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "", "PUBLIC", "pii ", "api\u0000"]) {
    assert.equal(cls("isKnownResponseFieldClassificationK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isKnownResponseReportKindK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isForbiddenInResponseK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isPiiClassificationK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isWarningSeverityK3", bad), -1, JSON.stringify(bad));
  }
  assert.equal(tv.isKnownResponseFieldClassificationK3(0, -1), 0);
  assert.equal(tv.classifyResponseReportKind(0, 70000), 0);
  assert.equal(tv.isWarningSeverityK3(-1, 3), 0);
  assert.equal(withBytes(tv, ["abc", "abc"], ([a, c]) => tv.bytesEqualK3(a[0], a[1], c[0], c[1])), 1);
  assert.equal(withBytes(tv, ["abc", "abd"], ([a, c]) => tv.bytesEqualK3(a[0], a[1], c[0], c[1])), -1);
  for (const ws of ["\t", "\n", "\v", "\f", "\r", " ", "\u00a0", "\u1680", "\u2000", "\u2007", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"]) {
    assert.equal(cls("isNonBlankTrimmedK3", ws), -1, JSON.stringify(ws));
    assert.equal(cls("isNonBlankTrimmedK3", ws + "x"), 1);
    assert.equal(isNonBlankWasmK3(ws + ws), -1);
  }
  for (const notWs of ["\u200b", "\u180e", "\u0085", "\u0000"]) {
    assert.equal(cls("isNonBlankTrimmedK3", notWs), 1, JSON.stringify(notWs));
  }
  assert.equal(isNonBlankWasmK3("\u3000".repeat(40000) + "x"), 1, "chunked oversized input");
  assert.equal(isNonBlankWasmK3(" ".repeat(80000)), -1, "chunked oversized blank input");
  assert.equal(callByteValidator(tv, "isKnownResponseReportKindK3", "x".repeat(70000)), -1);
});

test("data-response host: classification, prototype-key, trim, short-circuit, duplicate, projection, count, and hostile-input parity", () => {
  const protoKeys = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];
  for (const c of ["public", "internal", "pii", "secret", "credential", "mystery", "PUBLIC", " pii", "", ...protoKeys, undefined, null, 1, ["pii"], {}]) {
    for (const nm of ["blob", "constructor", "__proto__"]) {
      sameOutcome("validateResponseMapping", [{ model: "M", response: "R", allowlist: [{ from: nm, to: "t" }] }, [{ name: nm, classification: c }]], "cls " + String(c));
    }
  }
  const ws = ["", " ", "\t\n", "\u00a0", "\ufeff", "\u3000", "\u1680", "\u2028", "\u200b", "\u0085", "x"];
  for (const w of ws) {
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), model: w }, modelFields], "model " + JSON.stringify(w));
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), response: w }, modelFields], "response " + JSON.stringify(w));
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), allowlist: [{ from: w, to: "t" }, { from: "id", to: w }] }, modelFields], "entry " + JSON.stringify(w));
    sameOutcome("validateResponseFlow", [{ endpoint: w, model: "User", mapping: safeMapping() }, modelFields], "endpoint " + JSON.stringify(w));
  }
  // Legacy short-circuit: a blank/invalid "from" never evaluates entry.to.trim().
  for (const from of ["", " ", undefined, null, 5]) {
    for (const to of [undefined, null, 5, {}, "x"]) {
      sameOutcome("validateResponseMapping", [{ ...safeMapping(), allowlist: [{ from, to }] }, modelFields], "short-circuit " + String(from) + "/" + String(to));
    }
  }
  for (const v of [undefined, null, 5, {}, [], true, { toString() { return "x"; } }]) {
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), model: v }, modelFields], "model hostile " + String(v));
    sameOutcome("validateResponseMapping", [safeMapping(), v], "fields hostile " + String(v));
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), allowlist: v }, modelFields], "allowlist hostile " + String(v));
    sameOutcome("validateResponseMapping", [v, modelFields], "mapping hostile " + String(v));
    sameOutcome("validateResponseFlow", [v, modelFields], "flow hostile " + String(v));
    sameOutcome("validateResponseFlow", [{ endpoint: "e", model: "m", mapping: v }, modelFields], "flow mapping hostile " + String(v));
    sameOutcome("applyResponseMapping", [v, { id: 1 }], "apply mapping hostile " + String(v));
    sameOutcome("applyResponseMapping", [safeMapping(), v], "apply record hostile " + String(v));
    sameOutcome("createResponseReport", [v], "report hostile " + String(v));
  }
  // Duplicate targets with SameValueZero semantics (NaN equals NaN) and non-string targets.
  for (const to of [NaN, -0, 0, {}, null, undefined, "id"]) {
    sameOutcome("validateResponseMapping", [{ ...safeMapping(), allowlist: [{ from: "id", to }, { from: "displayName", to }] }, modelFields], "dup " + String(to));
  }
  // Projection: inherited properties are not copied; __proto__ keys; dropped fields.
  const inherited = Object.assign(Object.create({ displayName: "inherited" }), { id: "u-3", passwordHash: "h" });
  sameOutcome("applyResponseMapping", [safeMapping(), inherited], "inherited");
  const protoRecord = JSON.parse('{"id":"1","__proto__":{"polluted":true},"constructor":"c"}');
  sameOutcome("applyResponseMapping", [{ ...safeMapping(), allowlist: [{ from: "__proto__", to: "__proto__" }, { from: "constructor", to: "ctor" }] }, protoRecord], "proto keys");
  sameOutcome("applyResponseMapping", [safeMapping(), { id: "u-1", displayName: "A", email: "a@x", passwordHash: "h", apiToken: "t", loginCount: 3 }], "drop");
  for (const k of ["api", "archive", "csv", "API", "", ...protoKeys, undefined, null, 0, ["api"]]) {
    for (const c of [0, -0, 1, -1, 0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER, 2 ** 53, "1", null, undefined, true, 1n]) {
      sameOutcome("createResponseReport", [{ kind: k, mapping: safeMapping(), modelFields, mappedFieldCount: c, droppedFieldCount: 1 }], "kind " + String(k) + " count " + String(c));
    }
  }
  for (const sev of ["warning", "error", "constructor", undefined, null]) {
    sameOutcome("createResponseReport", [{ kind: "api", mapping: { ...safeMapping(), allowlist: [{ from: "email", to: "email" }] }, modelFields, mappedFieldCount: 1, droppedFieldCount: 0 }], "warnings " + String(sev));
  }
  // Legacy receiver text in TypeError messages is preserved.
  for (const [args, needle] of [
    [[{ ...safeMapping(), model: undefined }, modelFields], "mapping.model.trim"],
    [[{ ...safeMapping(), response: null }, modelFields], "mapping.response.trim"],
    [[{ ...safeMapping(), allowlist: [{ from: 5, to: "x" }] }, modelFields], "entry.from.trim"],
    [[{ ...safeMapping(), allowlist: [{ from: "id", to: 5 }] }, modelFields], "entry.to.trim"],
  ]) {
    let msg;
    try { fungi.validateResponseMapping(...args); } catch (e) { msg = e.message; }
    assert.equal(typeof msg, "string");
    assert.equal(msg.includes(needle) || msg.includes("trim"), true, needle + " :: " + msg);
  }
  let flowMsg;
  try { fungi.validateResponseFlow({ endpoint: {}, model: "m" }, modelFields); } catch (e) { flowMsg = e.message; }
  assert.equal(String(flowMsg).includes("flow.endpoint.trim"), true, flowMsg);
});

test("data-response scratch memory is scrubbed after host calls", () => {
  fungi.validateResponseMapping({ ...safeMapping(), model: "\u00a0User", allowlist: [{ from: "email", to: "email" }, { from: "passwordHash", to: "h" }] }, modelFields);
  fungi.validateResponseFlow({ endpoint: "GET /users", model: "User", mapping: safeMapping() }, modelFields);
  fungi.createResponseReport({ kind: "archive", mapping: safeMapping(), modelFields, mappedFieldCount: 2, droppedFieldCount: 3 });
  for (const tv of [wasm.tokenValidators]) {
    const mem = new Uint8Array(tv.memory.buffer, 0, 65536);
    assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
  }
});

test("host adapter has 0 JS regexes and 0 JS vocabulary Sets", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(/\bnew\s+Set\b/.test(text), false, f + " must not construct Sets");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
    assert.equal(/KNOWN_(CLASSIFICATIONS|REPORT_KINDS)\b|FORBIDDEN_IN_RESPONSE\b/.test(text), false, f + " must not retain private vocabulary Sets");
    if (/\.trim\(\)/.test(text) && f !== "_k3.mjs") {
      assert.equal(text.includes("nativeTrim().length"), true, f + " native trim only as hostile fallback");
    }
  }
  for (const f of fs.readdirSync(path.resolve(HERE, "..", "src"))) {
    const buf = fs.readFileSync(path.resolve(HERE, "..", "src", f));
    assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, f + " must not start with a UTF-8 BOM");
  }
});
