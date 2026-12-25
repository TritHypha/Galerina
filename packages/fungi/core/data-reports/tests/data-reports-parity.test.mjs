import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { wasm, callByteValidator, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-reports/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-reports", "tests");

const LEGACY_TEST_FILES = [
  "reports-contracts.test.mjs"
];

test("data-reports WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-reports.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_reports_contract_policy", "data_reports_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-reports WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datareportsContractAdmissionK3;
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

test("differential parity: data-reports export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-reports exported functions agree with packages-ts dist on probe inputs", () => {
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

test("differential parity: legacy data-reports test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-reports", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});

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

const codes = (d) => d.map((x) => x.code);
function sameOutcome(k, args, label) {
  assert.deepEqual(outcome(fungi[k], args), outcome(legacy[k], args), k + " " + label);
}
const clean = () => ({
  kind: "app.pipeline-report.json",
  producer: "@galerina/data-pipeline",
  generatedAt: "2026-07-10T12:00:00Z",
  status: "success",
  diagnostics: [],
  counts: { processed: 100, failed: 0 },
});

test("data-reports WASM contract policy: blank text, vocabulary, timestamps, counts, status invariants, derivation", () => {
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
  assert.equal(cp.vocabularyUnknownK3(-1), 1);
  assert.equal(cp.vocabularyUnknownK3(1), -1);
  assert.equal(cp.vocabularyUnknownK3(0), 0);
  assert.equal(cp.vocabularyUnknownK3(-7), 0);
  assert.equal(cp.timestampInvalidK3(1), 1);
  assert.equal(cp.timestampInvalidK3(0), -1);
  assert.equal(cp.timestampInvalidK3(2), 0);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 9007199254740991n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 5n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(3, 5n), 0);
  for (const [flag, v, want] of [[1, 0n, -1], [1, 4n, -1], [1, -1n, 1], [0, 0n, 1], [2, 0n, 0]]) {
    assert.equal(cp.countInvalidK3(flag, v), want, flag + "," + v);
  }
  for (const s of [-1, 1]) for (const e of [0, 1]) {
    assert.equal(cp.statusContradictionK3(s, e), s === 1 && e === 1 ? 1 : -1, "contradiction " + s + "," + e);
    assert.equal(cp.failureUnexplainedK3(s, e), s === 1 && e === 0 ? 1 : -1, "unexplained " + s + "," + e);
  }
  assert.equal(cp.statusContradictionK3(0, 1), 0);
  assert.equal(cp.statusContradictionK3(-1, 9), -1, "non-success decides before out-of-domain flag");
  assert.equal(cp.statusContradictionK3(1, 9), 0);
  assert.equal(cp.statusContradictionK3(2, 1), 0);
  assert.equal(cp.failureUnexplainedK3(0, 0), 0);
  assert.equal(cp.failureUnexplainedK3(-1, 9), -1);
  assert.equal(cp.failureUnexplainedK3(1, 9), 0);
  assert.equal(cp.deriveStatusCode(1, 0), 3);
  assert.equal(cp.deriveStatusCode(1, 1), 3);
  assert.equal(cp.deriveStatusCode(1, 7), 3, "error decides before warning flag");
  assert.equal(cp.deriveStatusCode(0, 1), 2);
  assert.equal(cp.deriveStatusCode(0, 0), 1);
  assert.equal(cp.deriveStatusCode(0, 7), 0);
  assert.equal(cp.deriveStatusCode(2, 0), 0);
});

test("data-reports WASM token validators: kind, status, severity vocabularies, prototype immunity, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const cls = (fn, s) => withBytes(tv, [s], ([a]) => tv[fn](a[0], a[1]));
  fungi.KNOWN_DATA_REPORT_KINDS.forEach((k, i) => {
    assert.equal(cls("classifyDataReportKind", k), i + 1, k);
    assert.equal(cls("isKnownDataReportKindK3", k), 1, k);
  });
  ["success", "partial", "failed"].forEach((s, i) => assert.equal(cls("classifyDataReportStatus", s), i + 1, s));
  ["warning", "error"].forEach((s, i) => assert.equal(cls("classifyDiagnosticSeverity", s), i + 1, s));
  assert.equal(cls("isSuccessStatusK3", "success"), 1);
  assert.equal(cls("isSuccessStatusK3", "partial"), -1);
  assert.equal(cls("isFailedStatusK3", "failed"), 1);
  assert.equal(cls("isFailedStatusK3", "success"), -1);
  assert.equal(cls("isErrorSeverityK3", "error"), 1);
  assert.equal(cls("isErrorSeverityK3", "warning"), -1);
  assert.equal(cls("isWarningSeverityK3", "warning"), 1);
  assert.equal(cls("isWarningSeverityK3", "error"), -1);
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "", "SUCCESS", "success ", "app.pipeline-report.json\u0000", "app.mystery-report.json"]) {
    assert.equal(cls("isKnownDataReportKindK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isKnownDataReportStatusK3", bad), -1, JSON.stringify(bad));
    assert.equal(cls("isKnownDiagnosticSeverityK3", bad), -1, JSON.stringify(bad));
  }
  assert.equal(tv.isKnownDataReportKindK3(0, -1), 0);
  assert.equal(tv.classifyDataReportStatus(0, 70000), 0);
  assert.equal(tv.classifyDiagnosticSeverity(-1, 3), 0);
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
  assert.equal(callByteValidator(tv, "isKnownDataReportKindK3", "x".repeat(70000)), -1);
});

test("data-reports host: vocabulary, prototype-key, trim, count, and hostile-input parity", () => {
  for (const k of [...fungi.KNOWN_DATA_REPORT_KINDS, "constructor", "__proto__", "toString", "hasOwnProperty", "", "app.x.json"]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), kind: k }], "kind " + k);
  }
  for (const k of [undefined, null, 1, {}, [], true]) sameOutcome("validateDataReportEnvelope", [{ ...clean(), kind: k }], "kind hostile");
  for (const s of ["success", "partial", "failed", "constructor", "__proto__", "toString", "", undefined, null, 3]) {
    for (const diagnostics of [[], [{ code: "c", severity: "error", message: "m" }], [{ code: "c", severity: "warning", message: "m" }]]) {
      sameOutcome("validateDataReportEnvelope", [{ ...clean(), status: s, diagnostics }], "status " + String(s));
    }
  }
  for (const sev of ["warning", "error", "info", "constructor", "__proto__", "toString", undefined, null, 1, {}]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), diagnostics: [{ code: "c", severity: sev, message: "m" }] }], "severity " + String(sev));
    sameOutcome("deriveDataReportStatus", [[{ code: "c", severity: sev, message: "m" }]], "derive severity " + String(sev));
  }
  for (const p of ["", " ", "\t\n", "\u00a0", "\ufeff", "\u3000", "\u200b", "x", "\u0085", undefined, null, 5, {}, [], true, { toString() { return "x"; } }]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), producer: p }], "producer " + String(p));
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), diagnostics: [{ code: p, severity: "warning", message: "m" }] }], "code " + String(p));
  }
  for (const c of [0, -0, 1, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER, 2 ** 53, "1", null, undefined, true, 1n, -1n, {}]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), counts: { n: c } }], "count " + String(c));
  }
  for (const counts of [undefined, null, 5, "ab", [1], []]) sameOutcome("validateDataReportEnvelope", [{ ...clean(), counts }], "counts " + String(counts));
  for (const d of [undefined, null, {}, "x", 3, [null], [undefined], [1]]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), diagnostics: d }], "diagnostics hostile");
    sameOutcome("deriveDataReportStatus", [d], "derive hostile");
  }
  for (const g of ["2026-07-10T12:00:00Z", "not-a-date", "", undefined, null, 0, {}, []]) {
    sameOutcome("validateDataReportEnvelope", [{ ...clean(), generatedAt: g }], "generatedAt " + String(g));
  }
  for (const e of [undefined, null, 1, "x", [], {}]) sameOutcome("validateDataReportEnvelope", [e], "envelope hostile");
  for (const i of [undefined, null, 1, "x", {}, { kind: "app.archive-report.json", producer: "p" }, { diagnostics: null }, { diagnostics: [null] }]) {
    sameOutcome("createDataReportEnvelope", [i], "input hostile");
  }
  // Legacy receiver text in TypeError messages is preserved.
  for (const p of [undefined, null, 5, {}]) {
    let msg;
    try { fungi.validateDataReportEnvelope({ ...clean(), producer: p }); } catch (e) { msg = e.message; }
    assert.equal(typeof msg, "string");
    assert.equal(msg.includes("trim"), true, msg);
  }
});

test("data-reports scratch memory is scrubbed after host calls", () => {
  fungi.validateDataReportEnvelope({ ...clean(), producer: "\u00a0producer", diagnostics: [{ code: "code", severity: "error", message: "m" }], status: "failed" });
  fungi.deriveDataReportStatus([{ severity: "warning" }]);
  fungi.createDataReportEnvelope({ kind: "app.archive-report.json", producer: "p", diagnostics: [{ severity: "error" }] });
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
    assert.equal(/KNOWN_(KINDS|STATUSES|SEVERITIES)\b/.test(text), false, f + " must not retain private vocabulary Sets");
    assert.equal(/\.trim\(\)/.test(text) ? text.includes('typeof envelope.producer !== "string"') || f === "_k3.mjs" : true, true, f + " native trim only as hostile fallback");
  }
});
