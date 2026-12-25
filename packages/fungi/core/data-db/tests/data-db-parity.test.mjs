import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-db/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-db", "tests");

const LEGACY_TEST_FILES = [
  "db-contracts.test.mjs"
];

test("data-db WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-db.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_db_contract_policy", "data_db_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-db WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datadbContractAdmissionK3;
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

test("differential parity: data-db export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-db exported functions agree with packages-ts dist on probe inputs", () => {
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


test("data-db WASM contract policy: requirements, optional refs, warnings, empty lengths, counting admission", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(0), 1);
  assert.equal(cp.isK3Verdict(2), 0);
  assert.equal(cp.vAndK3(1, 1), 1);
  assert.equal(cp.vAndK3(-1, 0), -1);
  assert.equal(cp.vAndK3(1, 0), 0);
  assert.equal(cp.vAndK3(3, 1), 0);

  assert.equal(cp.requirementSatisfiedK3(1), 1);
  assert.equal(cp.requirementSatisfiedK3(0), -1);
  assert.equal(cp.requirementSatisfiedK3(2), 0);
  assert.equal(cp.requirementSatisfiedK3(-1), 0);

  assert.equal(cp.optionalRefValidK3(0, -1), 1);
  assert.equal(cp.optionalRefValidK3(1, 1), 1);
  assert.equal(cp.optionalRefValidK3(1, -1), -1);
  assert.equal(cp.optionalRefValidK3(1, 0), 0);
  assert.equal(cp.optionalRefValidK3(2, 1), 0);

  for (const k of [1, 4, 5, 6]) assert.equal(cp.permissionUndeclaredWarningK3(k, 0), -1, "kind " + k);
  assert.equal(cp.permissionUndeclaredWarningK3(2, 0), 1);
  assert.equal(cp.permissionUndeclaredWarningK3(3, 0), 1);
  assert.equal(cp.permissionUndeclaredWarningK3(2, 1), -1);
  assert.equal(cp.permissionUndeclaredWarningK3(-1, 0), -1);
  assert.equal(cp.permissionUndeclaredWarningK3(0, 0), 0);
  assert.equal(cp.permissionUndeclaredWarningK3(7, 0), 0);
  assert.equal(cp.permissionUndeclaredWarningK3(2, 2), 0);

  assert.equal(cp.responseOperationMissingK3(1, 0), 1);
  assert.equal(cp.responseOperationMissingK3(1, 1), -1);
  assert.equal(cp.responseOperationMissingK3(0, 0), -1);
  assert.equal(cp.responseOperationMissingK3(2, 0), 0);

  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 3n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.isZeroLengthK3(2, 0n), 0);

  for (const k of [1, 2, 3, 4, 5, 6]) assert.equal(cp.shouldCountKindK3(k), 1);
  assert.equal(cp.shouldCountKindK3(-1), -1);
  assert.equal(cp.shouldCountKindK3(0), 0);
  assert.equal(cp.shouldCountKindK3(7), 0);
});

test("data-db WASM token validators: kinds, prototype-leak immunity, report kinds, path safety, full JS trim set, scrubbing", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const codes = { model: 1, query: 2, command: 3, response: 4, archive: 5, report: 6 };
  for (const [k, c] of Object.entries(codes)) {
    assert.equal(callByteValidator(tv, "classifyDbOperationKind", k), c, k);
    assert.equal(callByteValidator(tv, "isKnownDbOperationKindK3", k), 1, k);
  }
  for (const bad of ["", "Query", "migration", "toString", "constructor", "__proto__", "valueOf", "hasOwnProperty"]) {
    assert.equal(callByteValidator(tv, "classifyDbOperationKind", bad), -1, bad);
    assert.equal(callByteValidator(tv, "isKnownDbOperationKindK3", bad), -1, bad);
  }

  for (const ok of ["app.a.json", "app.database-archive-report.json", "app.a-1.json"]) {
    assert.equal(callByteValidator(tv, "isReportKindTokenK3", ok), 1, ok);
  }
  for (const bad of ["app..json", "app.A.json", "app.a_b.json", "database-report", "", "APP.a.json", "app.a.json.json"]) {
    assert.equal(callByteValidator(tv, "isReportKindTokenK3", bad), -1, bad);
  }

  for (const ok of ["reports/db.json", "a", "./a", "a/...", "a/..b", "a/ ..", " /a"]) {
    assert.equal(callByteValidator(tv, "isSafeDbReportLocationK3", ok), 1, ok);
  }
  for (const bad of ["", " ", "\u00a0", "/etc/x", "\\up", "..", "..\\up.json", "a/../../b.json", "a\\..\\b", "C:x", "c:/x", "a/.."]) {
    assert.equal(callByteValidator(tv, "isSafeDbReportLocationK3", bad), -1, bad);
  }

  // Every ECMAScript TrimString whitespace code point is blank; near-misses are not.
  for (const w of ["\u0009", "\u000b", "\u000c", "\u0020", "\u00a0", "\u1680", "\u2000", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"]) {
    assert.equal(isNonBlankWasmK3(w + w), -1, JSON.stringify(w));
  }
  for (const w of ["\u200b", "\u180e", "\u0085", "x"]) {
    assert.equal(isNonBlankWasmK3(w), 1, JSON.stringify(w));
  }

  assert.equal(callTwoStringEqualK3(tv, "query", "query"), 1);
  assert.equal(callTwoStringEqualK3(tv, "query", "command"), -1);

  // Prototype-key kinds rejected through the public API.
  const proto = fungi.validateDbBoundaryOperation({ name: "n", kind: "toString", contractRef: "r" });
  assert.deepEqual(proto.map((d) => d.code), ["Galerina_DATA_DB_OPERATION_KIND_UNKNOWN"]);
  const report = fungi.createDbBoundaryReport({
    flow: { model: "M", operations: [{ name: "a", kind: "constructor", contractRef: "r" }], requirements: { parameterisedOnly: true, rawSqlDenied: true, responseMappingRequired: true } },
  });
  assert.equal(Object.values(report.operationCounts).reduce((a, b) => a + b, 0), 0);

  const mem = new Uint8Array(tv.memory.buffer, 0, 1024);
  assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
});

test("host adapter has 0 JS regexes and 0 JS vocabulary Sets", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(text.includes("REPORT_KIND_PATTERN"), false, f + " must not retain REPORT_KIND_PATTERN");
    assert.equal(text.includes("KNOWN_KINDS"), false, f + " must not retain KNOWN_KINDS");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
  }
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

test("differential parity: legacy data-db test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-db", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
