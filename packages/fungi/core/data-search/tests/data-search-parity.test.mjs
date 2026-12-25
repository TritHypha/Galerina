import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-search/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-search", "tests");

const LEGACY_TEST_FILES = [
  "search-contracts.test.mjs"
];

test("data-search WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-search.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_search_contract_policy", "data_search_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-search WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datasearchContractAdmissionK3;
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

test("differential parity: data-search export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-search exported functions agree with packages-ts dist on probe inputs", () => {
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

test("differential parity: legacy data-search test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-search", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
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

const goodDocument = () => ({
  id: "doc-1",
  fields: [
    { name: "title", kind: "text", searchable: true },
    { name: "created", kind: "date", searchable: false },
  ],
});
const safePolicy = () => ({ name: "articles", fieldAllowlist: ["title", "created"], piiFields: ["email"] });
const protoKeys = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];

test("data-search WASM contract policy: blank text, lengths, searchable, duplicates, vocabulary, PII, indexable, limit, offset, boosts, counts", () => {
  const cp = fungi.wasmModules.contractPolicy;
  for (const v of [-1, 0, 1]) assert.equal(cp.isK3Verdict(v), 1);
  for (const v of [-2, 2, 2147483647]) assert.equal(cp.isK3Verdict(v), 0);
  assert.equal(cp.requiredTextBlankK3(-1), 1);
  assert.equal(cp.requiredTextBlankK3(1), -1);
  assert.equal(cp.requiredTextBlankK3(0), 0);
  assert.equal(cp.requiredTextBlankK3(5), 0);
  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 3n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.isZeroLengthK3(2, 0n), 0);
  assert.equal(cp.isPositiveLengthK3(1, 1n), 1);
  assert.equal(cp.isPositiveLengthK3(1, 0n), -1);
  assert.equal(cp.isPositiveLengthK3(1, -4n), -1);
  assert.equal(cp.isPositiveLengthK3(0, 5n), -1);
  assert.equal(cp.isPositiveLengthK3(3, 5n), 0);
  assert.equal(cp.noSearchableFieldK3(0), 1);
  assert.equal(cp.noSearchableFieldK3(1), -1);
  assert.equal(cp.noSearchableFieldK3(2), 0);
  assert.equal(cp.duplicateFieldNameK3(1), 1);
  assert.equal(cp.duplicateFieldNameK3(0), -1);
  assert.equal(cp.duplicateFieldNameK3(-1), 0);
  assert.equal(cp.vocabularyUnknownK3(-1), 1);
  assert.equal(cp.vocabularyUnknownK3(1), -1);
  assert.equal(cp.vocabularyUnknownK3(0), 0);
  assert.equal(cp.vocabularyUnknownK3(4), 0);
  assert.equal(cp.piiFieldIndexedK3(1), 1);
  assert.equal(cp.piiFieldIndexedK3(0), -1);
  assert.equal(cp.piiFieldIndexedK3(7), 0);
  assert.equal(cp.noIndexableFieldsK3(1, 0), 1);
  assert.equal(cp.noIndexableFieldsK3(1, 1), -1);
  assert.equal(cp.noIndexableFieldsK3(-1, 0), -1);
  assert.equal(cp.noIndexableFieldsK3(-1, 1), -1);
  assert.equal(cp.noIndexableFieldsK3(0, 0), 0);
  assert.equal(cp.noIndexableFieldsK3(1, 2), 0);
  assert.equal(cp.noIndexableFieldsK3(3, 0), 0);
  assert.equal(cp.isPositiveSafeI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveSafeI64K3(1, -1n), -1);
  assert.equal(cp.isPositiveSafeI64K3(0, 5n), -1);
  assert.equal(cp.queryLimitInvalidK3(1, 1n), -1);
  assert.equal(cp.queryLimitInvalidK3(1, 0n), 1);
  assert.equal(cp.queryLimitInvalidK3(0, 0n), 1);
  assert.equal(cp.queryLimitInvalidK3(2, 1n), 0);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 0n), -1);
  assert.equal(cp.queryOffsetInvalidK3(0, 0, 0n), -1, "absent offset is valid");
  assert.equal(cp.queryOffsetInvalidK3(0, 5, 0n), -1, "absent offset decides before flags");
  assert.equal(cp.queryOffsetInvalidK3(1, 1, 0n), -1);
  assert.equal(cp.queryOffsetInvalidK3(1, 1, -1n), 1);
  assert.equal(cp.queryOffsetInvalidK3(1, 0, 0n), 1);
  assert.equal(cp.queryOffsetInvalidK3(2, 1, 0n), 0);
  assert.equal(cp.queryOffsetInvalidK3(1, 3, 0n), 0);
  assert.equal(cp.countInvalidK3(1, 0n), -1);
  assert.equal(cp.countInvalidK3(1, -1n), 1);
  assert.equal(cp.countInvalidK3(0, 0n), 1);
  assert.equal(cp.countInvalidK3(2, 0n), 0);
  assert.equal(cp.fieldBoostStrategyK3(1), 1);
  assert.equal(cp.fieldBoostStrategyK3(-1), -1);
  assert.equal(cp.fieldBoostStrategyK3(0), 0);
  assert.equal(cp.fieldBoostStrategyK3(2), 0);
  assert.equal(cp.boostInvalidK3(1, 1, 1), -1);
  assert.equal(cp.boostInvalidK3(-1, 0, 0), 1, "blank field decides before unevaluated factor flags");
  assert.equal(cp.boostInvalidK3(-1, 7, 7), 1);
  assert.equal(cp.boostInvalidK3(1, 0, 0), 1, "non-positive factor decides before unevaluated finite flag");
  assert.equal(cp.boostInvalidK3(1, 0, 9), 1);
  assert.equal(cp.boostInvalidK3(1, 1, 0), 1);
  assert.equal(cp.boostInvalidK3(0, 1, 1), 0);
  assert.equal(cp.boostInvalidK3(1, 2, 1), 0);
  assert.equal(cp.boostInvalidK3(1, 1, 2), 0);
});

test("data-search WASM token validators: field kinds, filter operators, ranking strategies, field_boost, warning severity, prototype immunity, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const cls = (fn, s) => withBytes(tv, [s], ([a]) => tv[fn](a[0], a[1]));
  ["text", "keyword", "number", "boolean", "date"].forEach((k, i) => {
    assert.equal(cls("classifySearchFieldKind", k), i + 1, k);
    assert.equal(cls("isKnownSearchFieldKindK3", k), 1, k);
  });
  ["eq", "neq", "lt", "lte", "gt", "gte", "in", "prefix"].forEach((k, i) => {
    assert.equal(cls("classifySearchFilterOperator", k), i + 1, k);
    assert.equal(cls("isKnownSearchFilterOperatorK3", k), 1, k);
  });
  ["relevance", "recency", "field_boost"].forEach((k, i) => {
    assert.equal(cls("classifySearchRankingStrategy", k), i + 1, k);
    assert.equal(cls("isKnownSearchRankingStrategyK3", k), 1, k);
  });
  assert.equal(cls("isFieldBoostStrategyK3", "field_boost"), 1);
  for (const s of ["relevance", "recency", "field_boosts", "FIELD_BOOST"]) assert.equal(cls("isFieldBoostStrategyK3", s), -1, s);
  assert.equal(cls("isWarningSeverityK3", "warning"), 1);
  assert.equal(cls("isWarningSeverityK3", "error"), -1);
  for (const bad of [...protoKeys, "", "Text", "text ", "eq\u0000", "in\u0000"]) {
    assert.equal(cls("isKnownSearchFieldKindK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isKnownSearchFilterOperatorK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isKnownSearchRankingStrategyK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isFieldBoostStrategyK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isWarningSeverityK3", bad), -1, JSON.stringify(bad));
  }
  assert.equal(tv.isKnownSearchFieldKindK3(0, -1), 0);
  assert.equal(tv.classifySearchFilterOperator(0, 70000), 0);
  assert.equal(tv.isWarningSeverityK3(-1, 3), 0);
  assert.equal(tv.classifySearchRankingStrategy(-1, 3), 0);
  assert.equal(withBytes(tv, ["abc", "abc"], ([a, c]) => tv.bytesEqualK3(a[0], a[1], c[0], c[1])), 1);
  assert.equal(withBytes(tv, ["abc", "abd"], ([a, c]) => tv.bytesEqualK3(a[0], a[1], c[0], c[1])), -1);
  for (const w of ["\t", "\n", "\v", "\f", "\r", " ", "\u00a0", "\u1680", "\u2000", "\u2007", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"]) {
    assert.equal(cls("isNonBlankTrimmedK3", w), -1, JSON.stringify(w));
    assert.equal(cls("isNonBlankTrimmedK3", w + "x"), 1);
    assert.equal(isNonBlankWasmK3(w + w), -1);
  }
  for (const notWs of ["\u200b", "\u180e", "\u0085", "\u0000"]) {
    assert.equal(cls("isNonBlankTrimmedK3", notWs), 1, JSON.stringify(notWs));
  }
  assert.equal(isNonBlankWasmK3("\u3000".repeat(40000) + "x"), 1, "chunked oversized input");
  assert.equal(isNonBlankWasmK3(" ".repeat(80000)), -1, "chunked oversized blank input");
  assert.equal(callByteValidator(tv, "isKnownSearchFieldKindK3", "x".repeat(70000)), -1);
});

test("data-search host: vocabulary, prototype-key, trim, duplicate, PII, limit, offset, boost, count, and hostile-input parity", () => {
  const ws = ["", " ", "\t\n", "\u00a0", "\ufeff", "\u3000", "\u1680", "\u2028", "\u200b", "\u0085", "x"];
  for (const w of ws) {
    sameOutcome("validateSearchDocument", [{ ...goodDocument(), id: w }], "id " + JSON.stringify(w));
    sameOutcome("validateSearchDocument", [{ id: "d", fields: [{ name: w, kind: "text", searchable: true }] }], "field " + JSON.stringify(w));
    sameOutcome("validateSearchIndexPolicy", [{ ...safePolicy(), name: w }], "policy name " + JSON.stringify(w));
    sameOutcome("validateSearchIndexPolicy", [{ ...safePolicy(), fieldAllowlist: [w, "title"] }], "allowlist " + JSON.stringify(w));
    sameOutcome("validateSearchQuery", [{ index: w, filters: [{ field: w, operator: "eq" }], limit: 1 }], "query " + JSON.stringify(w));
    sameOutcome("validateSearchRanking", [{ strategy: "field_boost", boosts: [{ field: w, factor: 2 }] }], "boost field " + JSON.stringify(w));
    sameOutcome("createSearchIndexReport", [{ index: w, policy: safePolicy(), documentCount: 1, skippedFieldCount: 0 }], "report index " + JSON.stringify(w));
  }
  for (const k of ["text", "keyword", "number", "boolean", "date", "vector", "TEXT", "", ...protoKeys, undefined, null, 1, ["text"], {}]) {
    sameOutcome("validateSearchDocument", [{ id: "d", fields: [{ name: "a", kind: k, searchable: true }] }], "kind " + String(k));
  }
  for (const op of ["eq", "neq", "lt", "lte", "gt", "gte", "in", "prefix", "regex", "", ...protoKeys, undefined, null, 0]) {
    sameOutcome("validateSearchQuery", [{ index: "a", filters: [{ field: "f", operator: op }], limit: 1 }], "op " + String(op));
  }
  for (const st of ["relevance", "recency", "field_boost", "ml_magic", "", ...protoKeys, undefined, null, ["field_boost"]]) {
    sameOutcome("validateSearchRanking", [{ strategy: st, boosts: [{ field: "title", factor: 1 }] }], "strategy " + String(st));
    sameOutcome("validateSearchRanking", [{ strategy: st }], "strategy no boosts " + String(st));
  }
  // Legacy short-circuit: a blank boost field never reads boost.factor.
  const throwingFactor = { field: " ", get factor() { throw new Error("factor read"); } };
  sameOutcome("validateSearchRanking", [{ strategy: "field_boost", boosts: [throwingFactor] }], "blank boost field skips factor");
  const throwingFinite = { field: "title", factor: { valueOf() { return -1; } } };
  sameOutcome("validateSearchRanking", [{ strategy: "field_boost", boosts: [throwingFinite] }], "non-positive factor");
  for (const fa of [0, -1, 1, NaN, Infinity, -Infinity, "2", null, undefined]) {
    sameOutcome("validateSearchRanking", [{ strategy: "field_boost", boosts: [{ field: "title", factor: fa }] }], "factor " + String(fa));
  }
  for (const n of [NaN, -0, 0, null, undefined, "title"]) {
    sameOutcome("validateSearchDocument", [{ id: "d", fields: [{ name: n, kind: "text", searchable: true }, { name: n, kind: "text", searchable: true }] }], "dup " + String(n));
    sameOutcome("validateSearchIndexPolicy", [{ name: "p", fieldAllowlist: [n], piiFields: [n] }], "pii " + String(n));
  }
  for (const pii of [null, undefined, 5, {}, "email", ["email"]]) {
    sameOutcome("validateSearchIndexPolicy", [{ name: "p", fieldAllowlist: ["email"], piiFields: pii }], "piiFields " + String(pii));
    sameOutcome("validateSearchIndexInput", [{ index: "i", document: goodDocument(), policy: { name: "p", fieldAllowlist: pii, piiFields: [] } }], "input allowlist " + String(pii));
  }
  for (const lim of [0, 1, -1, 2.5, NaN, Infinity, -Infinity, "1", null, undefined, 1n, 2 ** 53]) {
    for (const off of [undefined, 0, -1, null, NaN, 1n]) {
      sameOutcome("validateSearchQuery", [{ index: "a", filters: [], limit: lim, offset: off }], "limit " + String(lim) + " offset " + String(off));
    }
  }
  for (const c of [0, -1, 0.5, NaN, Infinity, "1", null, undefined, 1n]) {
    sameOutcome("createSearchIndexReport", [{ index: "a", policy: { ...safePolicy(), fieldAllowlist: [] }, documentCount: c, skippedFieldCount: c }], "count " + String(c));
  }
  for (const v of [undefined, null, 5, {}, [], true, "x"]) {
    sameOutcome("validateSearchDocument", [v], "doc hostile " + String(v));
    sameOutcome("validateSearchDocument", [{ id: v, fields: v }], "doc fields hostile " + String(v));
    sameOutcome("validateSearchIndexPolicy", [v], "policy hostile " + String(v));
    sameOutcome("validateSearchIndexInput", [v], "input hostile " + String(v));
    sameOutcome("validateSearchQuery", [v], "query hostile " + String(v));
    sameOutcome("validateSearchQuery", [{ index: "a", filters: v, limit: 1 }], "filters hostile " + String(v));
    sameOutcome("validateSearchRanking", [v], "ranking hostile " + String(v));
    sameOutcome("validateSearchRanking", [{ strategy: "field_boost", boosts: v }], "boosts hostile " + String(v));
    sameOutcome("createSearchIndexReport", [v], "report hostile " + String(v));
  }
  // Legacy receiver text in TypeError messages is preserved.
  for (const [k, args, needle] of [
    ["validateSearchDocument", [{ id: undefined, fields: [] }], "document.id.trim"],
    ["validateSearchDocument", [{ id: "d", fields: [{ name: null, kind: "text", searchable: true }] }], "field.name.trim"],
    ["validateSearchIndexPolicy", [{ name: 5, fieldAllowlist: [], piiFields: [] }], "policy.name.trim"],
    ["validateSearchIndexPolicy", [{ name: "p", fieldAllowlist: [undefined], piiFields: [] }], "field.trim"],
    ["validateSearchQuery", [{ index: {}, filters: [], limit: 1 }], "query.index.trim"],
    ["validateSearchRanking", [{ strategy: "field_boost", boosts: [{ field: null, factor: 1 }] }], "boost.field.trim"],
  ]) {
    let msg;
    try { fungi[k](...args); } catch (e) { msg = e.message; }
    assert.equal(typeof msg, "string", needle + " must throw");
    assert.equal(msg.includes("trim"), true, needle + " :: " + msg);
    sameOutcome(k, args, "receiver " + needle);
  }
});

test("data-search scratch memory is scrubbed after host calls", () => {
  fungi.validateSearchDocument({ id: "\u00a0doc", fields: [{ name: "title", kind: "keyword", searchable: true }] });
  fungi.validateSearchIndexPolicy({ name: "articles", fieldAllowlist: ["email"], piiFields: ["email"] });
  fungi.validateSearchIndexInput({ index: "articles", document: goodDocument(), policy: safePolicy() });
  fungi.validateSearchQuery({ index: "articles", filters: [{ field: "created", operator: "prefix" }], limit: 5, offset: 0 });
  fungi.validateSearchRanking({ strategy: "field_boost", boosts: [{ field: "title", factor: 2 }] });
  fungi.createSearchIndexReport({ index: "articles", policy: { ...safePolicy(), fieldAllowlist: [] }, documentCount: 1, skippedFieldCount: 0 });
  const mem = new Uint8Array(wasm.tokenValidators.memory.buffer, 0, 65536);
  assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
});

test("host adapter has 0 JS regexes and 0 JS vocabulary Sets", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(/\bnew\s+Set\b/.test(text), false, f + " must not construct Sets");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
    assert.equal(/KNOWN_(FIELD_KINDS|FILTER_OPERATORS|RANKING_STRATEGIES)\b/.test(text), false, f + " must not retain private vocabulary Sets");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
    if (/\.trim\(\)/.test(text) && f !== "_k3.mjs") {
      assert.equal(text.includes("nativeTrim().length"), true, f + " native trim only as hostile fallback");
    }
    const buf = fs.readFileSync(path.join(HOST_DIR, f));
    assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, f + " must not start with a UTF-8 BOM");
  }
  for (const f of fs.readdirSync(path.resolve(HERE, "..", "src"))) {
    const buf = fs.readFileSync(path.resolve(HERE, "..", "src", f));
    assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, f + " must not start with a UTF-8 BOM");
  }
});
