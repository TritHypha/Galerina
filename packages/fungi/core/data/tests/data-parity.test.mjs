import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import {
  wasm,
  callByteValidator,
  callTwoStringEqualK3,
  isNonBlankWasmK3,
} from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data", "tests");

const LEGACY_TEST_FILES = [
  "data-contracts.test.mjs"
];

test("data WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data.wasm-manifest.v1");
  assert.deepEqual(
    Object.keys(manifest.modules).sort(),
    ["data_contract_policy", "data_token_validators"]
  );
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data WASM K3 fail-closed verdicts and contract policy masks", () => {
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
  assert.equal(cp.dataContractAdmissionK3(0), 1);
  assert.equal(cp.dataContractAdmissionK3(1), -1);
  assert.equal(cp.dataContractAdmissionK3(-1), 0);

  assert.equal(cp.isK3Verdict(-1), 1);
  assert.equal(cp.isK3Verdict(0), 1);
  assert.equal(cp.isK3Verdict(1), 1);
  assert.equal(cp.isK3Verdict(2), 0);
  assert.equal(cp.isK3Verdict(-2), 0);

  assert.equal(cp.isPositiveSafeI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 9007199254740991n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveSafeI64K3(1, -5n), -1);
  assert.equal(cp.isPositiveSafeI64K3(0, 10n), -1);
  assert.equal(cp.isPositiveSafeI64K3(2, 10n), 0);

  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 42n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 0n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(-1, 0n), 0);

  assert.equal(cp.memoryLimitsViolationMask(1, 100n, 1, 200n, 1, 4n), 0);
  assert.equal(cp.memoryLimitsViolationMask(1, 0n, 1, -1n, 0, 0n), 7);
  assert.equal(cp.memoryLimitsViolationMask(2, 100n, 1, 200n, 1, 4n), -1);

  assert.equal(cp.boundaryViolationMask(1, 1, 1), 0);
  assert.equal(cp.boundaryViolationMask(-1, -1, 0), 7);
  assert.equal(cp.boundaryViolationMask(0, 1, 1), 1);
  assert.equal(cp.boundaryViolationMask(9, 1, 1), -1);

  assert.equal(cp.archiveIntegrityRefViolationMask(1, 1, 1), 0);
  assert.equal(cp.archiveIntegrityRefViolationMask(-1, -1, -1), 7);
  assert.equal(cp.archiveIntegrityRefViolationMask(2, 1, 1), -1);

  // reportEntryViolationMask: valid success, status contradiction, unexplained failure, out-of-domain
  assert.equal(cp.reportEntryViolationMask(1, 1, 1, 1, 1, 0n, 1, 0n), 0);
  assert.equal(cp.reportEntryViolationMask(1, 1, 1, 1, 1, 2n, 1, 0n), 64);
  assert.equal(cp.reportEntryViolationMask(1, 1, 1, 3, 1, 0n, 1, 0n), 128);
  assert.equal(cp.reportEntryViolationMask(1, 1, -1, 2, 1, 0n, 1, 1n), 4);
  assert.equal(cp.reportEntryViolationMask(1, 1, 1, 9, 1, 0n, 1, 0n), -1);

  assert.equal(cp.familyCoverageGapMask(127), 0);
  assert.equal(cp.familyCoverageGapMask(0), 127);
  assert.equal(cp.familyCoverageGapMask(126), 1);
  assert.equal(cp.familyCoverageGapMask(-1), -1);
  assert.equal(cp.familyCoverageGapMask(128), -1);

  assert.equal(cp.deriveFamilyOverallStatusCode(0, 0, 0, 0), 1);
  assert.equal(cp.deriveFamilyOverallStatusCode(0, 0, 1, 0), 2);
  assert.equal(cp.deriveFamilyOverallStatusCode(0, 0, 0, 1), 2);
  assert.equal(cp.deriveFamilyOverallStatusCode(1, 0, 0, 0), 3);
  assert.equal(cp.deriveFamilyOverallStatusCode(0, 1, 0, 0), 3);
  assert.equal(cp.deriveFamilyOverallStatusCode(2, 0, 0, 0), 0);
  assert.equal(cp.deriveFamilyOverallStatusCode(0, 0, 0, -1), 0);
});

test("data WASM token validators and scratch-memory scrubbing", () => {
  const tv = wasm.tokenValidators;

  // Constant-time bytesEqualK3
  assert.equal(callTwoStringEqualK3(tv, "@galerina/data-json", "@galerina/data-json"), 1);
  assert.equal(callTwoStringEqualK3(tv, "@galerina/data-json", "@galerina/data-html"), -1);
  assert.equal(tv.bytesEqualK3(0, -1, 0, 1), 0);

  // isNonBlankTrimmedK3
  assert.equal(isNonBlankWasmK3("archive.tar.gz"), 1);
  assert.equal(isNonBlankWasmK3("  \t\n\r\u00a0\ufeff  "), -1);
  assert.equal(isNonBlankWasmK3(""), -1);

  // isReportKindTokenK3
  assert.equal(callByteValidator(tv, "isReportKindTokenK3", "app.json-report.json"), 1);
  assert.equal(callByteValidator(tv, "isReportKindTokenK3", "app.a.json"), 1);
  assert.equal(callByteValidator(tv, "isReportKindTokenK3", "app..json"), -1);
  assert.equal(callByteValidator(tv, "isReportKindTokenK3", "app.Bad_Upper.json"), -1);
  assert.equal(callByteValidator(tv, "isReportKindTokenK3", "other.report.json"), -1);
  assert.equal(tv.isReportKindTokenK3(0, -1), 0);

  // isArchiveIntegrityReportKindK3
  assert.equal(callByteValidator(tv, "isArchiveIntegrityReportKindK3", "app.archive-integrity-report.json"), 1);
  assert.equal(callByteValidator(tv, "isArchiveIntegrityReportKindK3", "app.archive-report.json"), -1);

  // Family packages, boundaries, statuses, checksums
  for (let i = 0; i < fungi.DATA_FAMILY_PACKAGES.length; i += 1) {
    assert.equal(callByteValidator(tv, "classifyDataFamilyPackageK3", fungi.DATA_FAMILY_PACKAGES[i]), i + 1);
    assert.equal(callByteValidator(tv, "isKnownFamilyPackageK3", fungi.DATA_FAMILY_PACKAGES[i]), 1);
  }
  assert.equal(callByteValidator(tv, "isKnownFamilyPackageK3", "@galerina/other"), -1);

  for (const bnd of ["parse", "sanitize", "index", "archive", "database", "pipeline"]) {
    assert.equal(callByteValidator(tv, "isKnownSecurityBoundaryK3", bnd), 1);
  }
  assert.equal(callByteValidator(tv, "isKnownSecurityBoundaryK3", "unknown"), -1);

  assert.equal(callByteValidator(tv, "classifyReportStatusK3", "success"), 1);
  assert.equal(callByteValidator(tv, "classifyReportStatusK3", "partial"), 2);
  assert.equal(callByteValidator(tv, "classifyReportStatusK3", "failed"), 3);
  assert.equal(callByteValidator(tv, "classifyReportStatusK3", "ok"), -1);

  for (const alg of ["sha256", "sha384", "sha512", "blake3"]) {
    assert.equal(callByteValidator(tv, "isKnownChecksumAlgorithmK3", alg), 1);
  }
  assert.equal(callByteValidator(tv, "isKnownChecksumAlgorithmK3", "md5"), -1);

  // Scratch memory must be zeroed after calls
  const mem = new Uint8Array(tv.memory.buffer);
  for (let i = 0; i < 64; i += 1) {
    assert.equal(mem[i], 0, `scratch byte ${i} not scrubbed`);
  }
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

test("differential parity: data export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data exported functions agree with packages-ts dist on probe inputs", () => {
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

test("differential parity: legacy data test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
