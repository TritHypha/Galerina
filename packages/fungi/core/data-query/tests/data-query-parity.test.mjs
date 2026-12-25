import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import {
  callByteValidator,
  callTwoStringEqualK3,
  isNonBlankWasmK3,
  isParameterIdentifierWasm,
  containsInterpolationMarkerWasm,
  hasStackedStatementWasm,
  scanPlaceholdersWasm,
} from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-query/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-query", "tests");

const LEGACY_TEST_FILES = [
  "query-contracts.test.mjs"
];

test("data-query WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-query.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_query_contract_policy", "data_query_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-query WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.dataqueryContractAdmissionK3;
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

test("differential parity: data-query export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-query exported functions agree with packages-ts dist on probe inputs", () => {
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

const codes = (d) => d.map((x) => x.code);
function sameOutcome(k, args, label) {
  assert.deepEqual(outcome(fungi[k], args), outcome(legacy[k], args), k + " " + label);
}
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

const findUser = {
  name: "findUserByEmail",
  model: "User",
  parameters: [{ name: "email", type: "string" }],
  template: "select id, email from users where email = :email",
  resultType: "UserRow",
  cardinality: "option",
};

test("data-query WASM contract policy: raw-SQL denial, unreviewed exceptions, expiry", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(-1), 1);
  assert.equal(cp.isK3Verdict(0), 1);
  assert.equal(cp.isK3Verdict(1), 1);
  assert.equal(cp.isK3Verdict(2), 0);
  assert.equal(cp.dataqueryContractAdmissionK3(0), 1);
  assert.equal(cp.rawSqlDenialMissingK3(1), -1);
  assert.equal(cp.rawSqlDenialMissingK3(0), 1);
  assert.equal(cp.rawSqlDenialMissingK3(2), 0);
  assert.equal(cp.rawSqlDenialMissingK3(-1), 0);
  for (const q of [-1, 1]) for (const r of [-1, 1]) for (const j of [-1, 1]) {
    assert.equal(cp.exceptionUnreviewedK3(q, r, j), q === -1 || r === -1 || j === -1 ? 1 : -1, [q, r, j].join(","));
  }
  assert.equal(cp.exceptionUnreviewedK3(0, 1, 1), 0);
  assert.equal(cp.exceptionUnreviewedK3(-1, 0, 0), 1, "blank first field decides before later UNKNOWN");
  assert.equal(cp.exceptionUnreviewedK3(1, 0, 1), 0);
  assert.equal(cp.exceptionUnreviewedK3(1, -1, 0), 1);
  assert.equal(cp.exceptionUnreviewedK3(1, 1, 0), 0);
  assert.equal(cp.exceptionUnreviewedK3(2, 1, 1), 0);
  assert.equal(cp.exceptionExpiryMissingK3(1), 1);
  assert.equal(cp.exceptionExpiryMissingK3(0), -1);
  assert.equal(cp.exceptionExpiryMissingK3(3), 0);
});

test("data-query WASM token validators: vocabularies, prototype immunity, identifiers, placeholders, markers, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const cls = (fn, s) => withBytes(tv, [s], ([a]) => tv[fn](a[0], a[1]));
  ["string", "integer", "float", "boolean", "timestamp", "uuid", "json", "binary"].forEach((w, i) => {
    assert.equal(cls("classifyParameterType", w), i + 1, w);
    assert.equal(cls("isKnownParameterTypeK3", w), 1, w);
  });
  ["option", "one", "many"].forEach((w, i) => assert.equal(cls("classifyCardinality", w), i + 1, w));
  ["insert", "update", "delete", "upsert"].forEach((w, i) => assert.equal(cls("classifyCommandEffect", w), i + 1, w));
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "String", "STRING", "insert ", ""]) {
    assert.equal(cls("isKnownParameterTypeK3", bad), -1, bad);
    assert.equal(cls("isKnownCardinalityK3", bad), -1, bad);
    assert.equal(cls("isKnownCommandEffectK3", bad), -1, bad);
  }
  assert.equal(cls("isSomeKindK3", "some"), 1);
  assert.equal(cls("isSomeKindK3", "none"), -1);
  assert.equal(cls("isWarningSeverityK3", "warning"), 1);
  assert.equal(cls("isWarningSeverityK3", "error"), -1);
  assert.equal(tv.isKnownParameterTypeK3(0, -1), 0);
  assert.equal(tv.isParameterIdentifierK3(0, 70000), 0);
  for (const ok of ["a", "_", "_0", "Abc_9", "Z"]) assert.equal(cls("isParameterIdentifierK3", ok), 1, ok);
  for (const bad of ["", "1a", "a-b", "a b", "\u00e9", "a.b", "null\u0000"]) assert.equal(cls("isParameterIdentifierK3", bad), -1, JSON.stringify(bad));
  assert.equal(cls("isParameterIdentifierK3", "null"), 1);
  // Full ECMAScript trim set
  for (const ws of ["\t", "\n", "\v", "\f", "\r", " ", "\u00a0", "\u1680", "\u2000", "\u2007", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"]) {
    assert.equal(cls("isNonBlankTrimmedK3", ws), -1, JSON.stringify(ws));
    assert.equal(cls("isNonBlankTrimmedK3", ws + "x"), 1);
  }
  assert.equal(cls("isNonBlankTrimmedK3", "\u200b"), 1, "U+200B is not trim whitespace");
  // Placeholders
  const scan = (t) => withBytes(tv, [t], ([a]) => {
    const out = [];
    let from = 0;
    while (from < a[1]) {
      const c = tv.nextPlaceholderColon(a[0], a[1], from);
      if (c < 0 || c >= a[1]) break;
      const e = tv.placeholderEnd(a[0], a[1], c);
      out.push([c, e]);
      from = e;
    }
    return out;
  });
  assert.deepEqual(scan("a :x, :y1 ::z :1 :_q"), [[2, 4], [6, 9], [11, 13], [17, 20]]);
  assert.deepEqual(scan(":"), []);
  assert.equal(tv.nextPlaceholderColon(0, 0, 0), 0);
  assert.equal(tv.nextPlaceholderColon(0, -1, 0), -1);
  assert.equal(tv.nextPlaceholderColon(0, 3, -1), -1);
  // Markers and stacked statements
  assert.equal(cls("containsInterpolationMarkerK3", "a $" + "{b}"), 1);
  assert.equal(cls("containsInterpolationMarkerK3", "a $ {b}"), -1);
  assert.equal(cls("containsInterpolationMarkerK3", "$"), -1);
  assert.equal(cls("hasStackedStatementK3", "select 1; drop"), 1);
  assert.equal(cls("hasStackedStatementK3", "select 1;"), -1);
  assert.equal(cls("hasStackedStatementK3", "select 1; \u3000\u00a0"), -1);
  assert.equal(cls("hasStackedStatementK3", ";x"), 1);
  assert.equal(cls("hasStackedStatementK3", "select 1"), -1);
  // Constant-time equality
  withBytes(tv, ["abc", "abc"], ([a, b]) => assert.equal(tv.bytesEqualK3(a[0], a[1], b[0], b[1]), 1));
  withBytes(tv, ["abc", "abd"], ([a, b]) => assert.equal(tv.bytesEqualK3(a[0], a[1], b[0], b[1]), -1));
});

test("data-query public API: prototype-like names, coercion, Unicode whitespace, hostile receivers, placeholders, options", () => {
  for (const t of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.ok(codes(fungi.validateTypedQuery({ ...findUser, parameters: [{ name: "email", type: t }] })).includes("Galerina_DATA_QUERY_PARAMETER_TYPE_UNKNOWN"), t);
    assert.ok(codes(fungi.validateTypedQuery({ ...findUser, cardinality: t })).includes("Galerina_DATA_QUERY_CARDINALITY_UNKNOWN"), t);
  }
  // RegExp.prototype.test coerces non-string names; Set.prototype.has does not coerce.
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: [{ name: null, type: "string" }, { name: "null", type: "string" }] }], "null name");
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: [{ name: ["email"], type: "string" }] }], "array name");
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: [{ name: Symbol.iterator, type: "string" }] }], "symbol name");
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: [{ name: "email", type: ["string"] }] }], "array type");
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: [{ name: NaN, type: "string" }, { name: NaN, type: "string" }] }], "NaN duplicate");
  // Placeholders
  for (const template of ["::email", ":email:", "x:1email", ":_a :email", ":email :ghost :ghost", ":\u00e9mail"]) {
    sameOutcome("validateTypedQuery", [{ ...findUser, template }], template);
  }
  // Stacked statements with Unicode whitespace tails
  for (const template of ["select :email;", "select :email; \u3000", "select :email;\u2028x", "select :email;;", ";"]) {
    sameOutcome("validateTypedQuery", [{ ...findUser, template }], template);
  }
  // Unicode whitespace blank checks and hostile trim receivers
  for (const ws of ["\u00a0", "\u3000", "\ufeff", "\u2003"]) {
    sameOutcome("validateTypedQuery", [{ ...findUser, name: ws, model: ws, resultType: ws, template: ws }], "ws");
  }
  for (const bad of [undefined, null, 5, {}, []]) {
    sameOutcome("validateTypedQuery", [{ ...findUser, name: bad }], "bad name");
    sameOutcome("validateTypedQuery", [{ ...findUser, template: bad }], "bad template");
    sameOutcome("validateTypedCommand", [{ name: "c", model: "m", effect: "insert", parameters: [], template: bad }], "bad template");
  }
  sameOutcome("validateTypedQuery", [{ ...findUser, template: new String("select :email; ") }], "boxed template");
  sameOutcome("validateTypedQuery", [{ ...findUser, parameters: null }], "null parameters");
  // Exceptions: short-circuit order and expiry
  const pol = { name: "default", rawSqlDenied: true, exceptions: [] };
  for (const e of [
    { queryName: " ", reviewedBy: "r", justification: "j", expiresAt: "never" },
    { queryName: "\u3000", reviewedBy: "r", justification: "j", expiresAt: "2026-01-01" },
    { queryName: 5, reviewedBy: "r", justification: "j", expiresAt: "2026-01-01" },
    { queryName: "q", reviewedBy: null, justification: undefined, expiresAt: undefined },
    { queryName: "q", reviewedBy: " ", justification: 7, expiresAt: 0 },
  ]) {
    sameOutcome("validateDatabaseAccessPolicy", [{ ...pol, exceptions: [e] }], "exception");
  }
  for (const d of [false, "true", 1, new Boolean(true), undefined]) {
    sameOutcome("validateDatabaseAccessPolicy", [{ ...pol, rawSqlDenied: d }], "denied");
  }
  // Options
  for (const k of ["some", "none", "constructor", undefined, new String("some")]) {
    sameOutcome("isSome", [{ kind: k, value: 1 }], "kind");
    sameOutcome("unwrapOr", [{ kind: k, value: 1 }, 0], "kind");
  }
  sameOutcome("isSome", [null], "null option");
  // Reports
  sameOutcome("createQueryReport", [{ flow: "f", queries: [findUser], commands: [], policy: { ...pol, exceptions: [{ queryName: "x", reviewedBy: "o", justification: "j", expiresAt: "2026-12-31" }] } }], "report");
});

test("data-query scratch memory is scrubbed to zero after validator calls", () => {
  const tv = fungi.wasmModules.tokenValidators;
  callByteValidator(tv, "classifyParameterType", "timestamp");
  callByteValidator(tv, "isKnownCardinalityK3", "option");
  callByteValidator(tv, "isKnownCommandEffectK3", "upsert");
  callTwoStringEqualK3(tv, "scratch-secret", "scratch-secret");
  isNonBlankWasmK3("scratch-secret");
  isNonBlankWasmK3("\u3000".repeat(40000) + "tail-secret");
  isParameterIdentifierWasm("scratch_secret");
  isParameterIdentifierWasm("s".repeat(70000));
  containsInterpolationMarkerWasm("scratch $" + "{secret}");
  containsInterpolationMarkerWasm("x".repeat(70000) + "$" + "{secret}");
  hasStackedStatementWasm("scratch; secret");
  hasStackedStatementWasm("x".repeat(70000) + "; " + "\u3000".repeat(10));
  hasStackedStatementWasm("x".repeat(70000) + "; secret");
  scanPlaceholdersWasm("select :scratch_secret, :other");
  scanPlaceholdersWasm("x".repeat(70000) + " :scratch_secret");
  fungi.validateTypedQuery({ ...findUser, name: "scratch-secret" });
  fungi.validateTypedCommand({ name: "scratch-secret", model: "m", effect: "insert", parameters: [{ name: "s", type: "uuid" }], template: "insert :s" });
  fungi.validateDatabaseAccessPolicy({ name: "scratch-secret", rawSqlDenied: true, exceptions: [{ queryName: "scratch", reviewedBy: "o", justification: "j", expiresAt: "2026-01-01" }] });
  fungi.isSome({ kind: "some", value: 1 });
  const mem = new Uint8Array(tv.memory.buffer, 0, 65536);
  assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
});

test("host adapter has 0 JS regexes and 0 JS vocabulary Sets", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(/\bnew\s+Set\b/.test(text), false, f + " must not construct Sets");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
    assert.equal(/KNOWN_[A-Z_]+\s*=/.test(text), false, f + " must not declare vocabulary tables");
  }
});

test("differential parity: legacy data-query test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-query", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
