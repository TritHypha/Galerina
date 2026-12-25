import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-database/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-database", "tests");

const LEGACY_TEST_FILES = [
  "database-contracts.test.mjs"
];

test("data-database WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-database.wasm-manifest.v1");
  assert.deepEqual(
    Object.keys(manifest.modules).sort(),
    ["data_database_contract_policy", "data_database_token_validators"]
  );
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-database WASM K3 fail-closed verdicts", () => {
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
  const cp = fungi.wasmModules.contractPolicy;
  const admit = cp.datadatabaseContractAdmissionK3;
  assert.equal(admit(0), 1);
  assert.equal(admit(1), -1);
  assert.equal(admit(5), -1);
  assert.equal(admit(-1), 0);
  assert.equal(admit(-2147483648), 0);

  // Kleene K3 conjunction
  assert.equal(cp.vAndK3(1, 1), 1);
  assert.equal(cp.vAndK3(1, 0), 0);
  assert.equal(cp.vAndK3(0, 1), 0);
  assert.equal(cp.vAndK3(0, -1), -1);
  assert.equal(cp.vAndK3(-1, 0), -1);
  assert.equal(cp.vAndK3(2, 1), 0);

  // Int64 safe bounds
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 9007199254740991n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 5n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(2, 5n), 0);

  assert.equal(cp.isPositiveSafeI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveSafeI64K3(0, 1n), -1);
  assert.equal(cp.isPositiveSafeI64K3(-1, 1n), 0);

  // Redaction hook policy
  assert.equal(cp.redactionHookOutcome(1, 0, -1), 2);
  assert.equal(cp.redactionHookOutcome(1, 1, -1), 2);
  assert.equal(cp.redactionHookOutcome(1, 1, 1), 1);
  assert.equal(cp.redactionHookOutcome(0, 0, -1), 1);
  assert.equal(cp.redactionHookOutcome(0, 1, 1), 1);
  assert.equal(cp.redactionHookOutcome(0, 1, -1), 3);
  assert.equal(cp.redactionHookOutcome(1, 1, 0), 0);
  assert.equal(cp.redactionHookOutcome(2, 0, -1), 0);

  // Classification hook & optional ref policy
  assert.equal(cp.classificationHookOutcome(0, -1), 2);
  assert.equal(cp.classificationHookOutcome(1, 1), 1);
  assert.equal(cp.classificationHookOutcome(1, -1), 3);
  assert.equal(cp.classificationHookOutcome(1, 0), 0);
  assert.equal(cp.classificationHookOutcome(2, 1), 0);

  assert.equal(cp.optionalRefValidK3(0, -1), 1);
  assert.equal(cp.optionalRefValidK3(1, 1), 1);
  assert.equal(cp.optionalRefValidK3(1, -1), -1);
  assert.equal(cp.optionalRefValidK3(1, 0), 0);

  // Schema & row count match
  assert.equal(cp.schemaVersionMatchK3(1), 1);
  assert.equal(cp.schemaVersionMatchK3(0), -1);
  assert.equal(cp.schemaVersionMatchK3(2), 0);
  assert.equal(cp.rowCountMatchK3(1, 100n, 1, 100n), 1);
  assert.equal(cp.rowCountMatchK3(1, 100n, 1, 99n), -1);
  assert.equal(cp.rowCountMatchK3(0, 100n, 1, 100n), 0);

  // Overflow-proof export report outcomes (including near MAX_SAFE_INTEGER)
  const MAX_SAFE = 9007199254740991n;
  assert.equal(cp.deriveExportReportOutcome(1, 2n, 1, 2n, 1, 0n), 1);
  assert.equal(cp.deriveExportReportOutcome(1, 2n, 1, 1n, 1, 1n), 2);
  assert.equal(cp.deriveExportReportOutcome(1, 0n, 1, 0n, 1, 0n), 3);
  assert.equal(cp.deriveExportReportOutcome(1, 2n, 1, 1n, 1, 0n), 4);
  assert.equal(cp.deriveExportReportOutcome(1, MAX_SAFE, 1, MAX_SAFE, 1, 1n), -1);
  assert.equal(cp.deriveExportReportOutcome(0, 2n, 1, 2n, 1, 0n), -2);
  assert.equal(cp.deriveExportReportOutcome(2, 2n, 1, 2n, 1, 0n), 0);

  // Overflow-proof restore report outcomes
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 2n, 1, 0n, 1, 150n, 1, 150n, 1), 1);
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 2n, 1, 0n, 1, 150n, 1, 150n, 0), 2);
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 1n, 1, 1n, 1, 150n, 1, 150n, 1), 2);
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 2n, 1, 0n, 1, 150n, 1, 149n, 1), 5);
  assert.equal(cp.deriveRestoreReportOutcome(1, 0n, 1, 0n, 1, 0n, 1, 0n, 1, 0n, 1), 3);
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 1n, 1, 0n, 1, 150n, 1, 150n, 1), 4);
  assert.equal(cp.deriveRestoreReportOutcome(1, MAX_SAFE, 1, MAX_SAFE, 1, 1n, 1, 0n, 1, 0n, 1), -1);
  assert.equal(cp.deriveRestoreReportOutcome(0, 2n, 1, 2n, 1, 0n, 1, 0n, 1, 0n, 1), -2);
  assert.equal(cp.deriveRestoreReportOutcome(1, 2n, 1, 2n, 1, 0n, 1, 0n, 1, 0n, 2), 0);
});

test("data-database WASM token validators: checksum vocabularies, prototype-leak immunity, hex digests, and scratch scrubbing", () => {
  const tv = fungi.wasmModules.tokenValidators;

  // Known checksum algorithms
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha256"), 64);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha384"), 96);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha512"), 128);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "blake3"), 64);

  // Broken hashes and JS Object.prototype keys rejected cleanly
  for (const bad of ["md5", "sha1", "", "SHA256", "toString", "constructor", "__proto__", "valueOf"]) {
    assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", bad), -1, bad);
    assert.equal(callByteValidator(tv, "isKnownChecksumAlgorithmK3", bad), -1, bad);
  }

  // Hex digest validation (case-insensitive ASCII hex, exact length, fail-closed expectedLen)
  const hex64 = "a1b2c3d4e5f60718293a4b5c6d7e8f90A1B2C3D4E5F60718293A4B5C6D7E8F90";
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", hex64, 64), 1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", hex64.slice(0, 63), 64), -1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "g" + hex64.slice(1), 64), -1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", hex64, 32), 0);

  // Constant-time byte equality and UTF-8 whitespace trimming
  assert.equal(callTwoStringEqualK3(tv, "users", "users"), 1);
  assert.equal(callTwoStringEqualK3(tv, "users", "orders"), -1);
  assert.equal(isNonBlankWasmK3("nightly"), 1);
  assert.equal(isNonBlankWasmK3(" \t\n\r\u00a0\ufeff "), -1);
  assert.equal(isNonBlankWasmK3(""), -1);

  // Prototype-key rejection via public API
  const protoDiag = fungi.validateDatabaseChecksum({ algorithm: "toString", digestHex: hex64 });
  assert.equal(protoDiag.length, 1);
  assert.equal(protoDiag[0].code, "Galerina_DATA_DATABASE_CHECKSUM_ALGORITHM_UNKNOWN");

  // Linear scratch memory must be zeroed after calls
  const mem = new Uint8Array(tv.memory.buffer, 0, 1024);
  assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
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

test("differential parity: data-database export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-database exported functions agree with packages-ts dist on probe inputs", () => {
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

test("host adapter has 0 imports from packages-ts and 0 JS regexes", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(text.includes("HEX_PATTERN"), false, f + " must not retain HEX_PATTERN");
    assert.equal(text.includes("DIGEST_HEX_LENGTH"), false, f + " must not retain DIGEST_HEX_LENGTH");
  }
});

test("differential parity: legacy data-database test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-database", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
