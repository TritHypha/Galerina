import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-archive/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-archive", "tests");

const LEGACY_TEST_FILES = [
  "archive-contracts.test.mjs"
];

test("data-archive WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-archive.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "data_archive_contract_policy",
    "data_archive_token_validators",
  ]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-archive WASM K3 fail-closed verdicts", () => {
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
  assert.equal(cp.dataarchiveContractAdmissionK3(0), 1);
  assert.equal(cp.dataarchiveContractAdmissionK3(1), -1);
  assert.equal(cp.dataarchiveContractAdmissionK3(5), -1);
  assert.equal(cp.dataarchiveContractAdmissionK3(-1), 0);
  assert.equal(cp.dataarchiveContractAdmissionK3(-2147483648), 0);

  // Kleene K3 AND
  assert.equal(cp.vAndK3(1, 1), 1);
  assert.equal(cp.vAndK3(1, 0), 0);
  assert.equal(cp.vAndK3(0, 1), 0);
  assert.equal(cp.vAndK3(-1, 0), -1);
  assert.equal(cp.vAndK3(0, -1), -1);
  assert.equal(cp.vAndK3(2, 1), 0);

  // Safe Int64 bounds
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 9007199254740991n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 5n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(2, 5n), 0);
  assert.equal(cp.isPositiveSafeI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveSafeI64K3(2, 1n), 0);

  // Signature & retention policies
  assert.equal(cp.signatureMetadataValidK3(1, 1), 1);
  assert.equal(cp.signatureMetadataValidK3(1, -1), -1);
  assert.equal(cp.signatureMetadataValidK3(0, 1), 0);
  assert.equal(cp.retentionPolicyValidK3(1, 1, 30n), 1);
  assert.equal(cp.retentionPolicyValidK3(1, 1, 0n), -1);
  assert.equal(cp.retentionPolicyValidK3(-1, 1, 30n), -1);
  assert.equal(cp.retentionPolicyValidK3(1, 2, 30n), 0);

  // Integrity report derived outcomes (including Int64 max overflow-proof check)
  assert.equal(cp.deriveIntegrityReportOutcome(1, 5n, 1, 5n, 1, 0n), 1);
  assert.equal(cp.deriveIntegrityReportOutcome(1, 5n, 1, 4n, 1, 1n), 2);
  assert.equal(cp.deriveIntegrityReportOutcome(1, 0n, 1, 0n, 1, 0n), 3);
  assert.equal(cp.deriveIntegrityReportOutcome(1, 5n, 1, 3n, 1, 0n), 4);
  assert.equal(cp.deriveIntegrityReportOutcome(1, 5n, 1, 4n, 1, 2n), -1);
  assert.equal(cp.deriveIntegrityReportOutcome(1, 9223372036854775807n, 1, 9223372036854775807n, 1, 1n), -1);
  assert.equal(cp.deriveIntegrityReportOutcome(0, 0n, 1, 0n, 1, 0n), -2);
  assert.equal(cp.deriveIntegrityReportOutcome(2, 0n, 1, 0n, 1, 0n), 0);

  // Restore report derived outcomes (including Int64 max overflow-proof check)
  assert.equal(cp.deriveRestoreReportOutcome(1, 4n, 1, 4n, 1, 0n, 1, 4n), 1);
  assert.equal(cp.deriveRestoreReportOutcome(1, 4n, 1, 3n, 1, 1n, 1, 3n), 2);
  assert.equal(cp.deriveRestoreReportOutcome(1, 0n, 1, 0n, 1, 0n, 1, 0n), 3);
  assert.equal(cp.deriveRestoreReportOutcome(1, 4n, 1, 4n, 1, 0n, 1, 2n), 4);
  assert.equal(cp.deriveRestoreReportOutcome(1, 4n, 1, 2n, 1, 0n, 1, 3n), -1);
  assert.equal(cp.deriveRestoreReportOutcome(1, 9223372036854775807n, 1, 9223372036854775807n, 1, 1n, 1, 0n), -1);
  assert.equal(cp.deriveRestoreReportOutcome(1, -1n, 1, 0n, 1, 0n, 1, 0n), -2);
  assert.equal(cp.deriveRestoreReportOutcome(2, 0n, 1, 0n, 1, 0n, 1, 0n), 0);
});

test("data-archive WASM token validators: vocabularies, hex, zip-slip paths, constant-time equality, and scratch scrubbing", () => {
  const tv = fungi.wasmModules.tokenValidators;

  // Constant-time byte equality
  assert.equal(callTwoStringEqualK3(tv, "sha256", "sha256"), 1);
  assert.equal(callTwoStringEqualK3(tv, "sha256", "sha512"), -1);
  assert.equal(callTwoStringEqualK3(tv, "", ""), 1);
  assert.equal(tv.bytesEqualK3(0, -1, 0, 1), 0);
  assert.equal(tv.bytesEqualK3(0, 65537, 0, 1), 0);

  // Non-blank trimmed check (ASCII ws + NBSP + BOM)
  assert.equal(isNonBlankWasmK3("backup.tar"), 1);
  assert.equal(isNonBlankWasmK3("   \t\n\r\u00a0\ufeff  "), -1);
  assert.equal(isNonBlankWasmK3(""), -1);
  assert.equal(tv.isNonBlankTrimmedK3(0, -1), 0);
  assert.equal(tv.isNonBlankTrimmedK3(0, 65537), 0);

  // Checksum algorithms (including Object.prototype leak closure)
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha256"), 64);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha384"), 96);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "sha512"), 128);
  assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", "blake3"), 64);
  for (const bad of ["md5", "sha1", "", "SHA256", "toString", "constructor", "__proto__"]) {
    assert.equal(callByteValidator(tv, "checksumAlgorithmExpectedHexLen", bad), -1, bad);
    assert.equal(callByteValidator(tv, "isKnownChecksumAlgorithmK3", bad), -1, bad);
  }
  assert.equal(tv.checksumAlgorithmExpectedHexLen(0, -1), 0);

  // Hex digest validation
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "a".repeat(64), 64), 1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "A".repeat(64), 64), 1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "0123456789abcdefABCDEF".repeat(4) + "01234567", 96), 1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "f".repeat(128), 128), 1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "a".repeat(63), 64), -1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "g".repeat(64), 64), -1);
  assert.equal(callByteValidator(tv, "validateChecksumDigestK3", "a".repeat(64), 32), 0);

  // Signature algorithms
  for (const ok of ["ed25519", "ecdsa_p256", "rsa_pss_2048"]) {
    assert.equal(callByteValidator(tv, "isKnownSignatureAlgorithmK3", ok), 1, ok);
  }
  for (const bad of ["rsa_sha1", "hmac", "", "toString", "constructor"]) {
    assert.equal(callByteValidator(tv, "isKnownSignatureAlgorithmK3", bad), -1, bad);
  }

  // Archive path zip-slip safety
  for (const safe of ["data/users.json", "a/b/c.txt", "a/.../b", "a/.hidden", "a/foo..bar", "a/..foo", "single"]) {
    assert.equal(callByteValidator(tv, "isSafeArchivePathK3", safe), 1, safe);
  }
  for (const bad of ["", "/etc/passwd", "\\windows\\sys", "C:file.txt", "c:\\file.txt", "..", "../a", "a/..", "a/../b", "a\\..\\b"]) {
    assert.equal(callByteValidator(tv, "isSafeArchivePathK3", bad), -1, bad);
  }
  assert.equal(tv.isSafeArchivePathK3(0, -1), 0);
  assert.equal(tv.isSafeArchivePathK3(0, 65537), 0);

  // Scratch-memory scrubbing after host calls
  fungi.validateChecksumRef({ algorithm: "sha256", digestHex: "ab".repeat(32) });
  fungi.validateArchiveItem({
    path: "secret/path/file.bin",
    content: { sizeBytes: 42, checksum: { algorithm: "blake3", digestHex: "cd".repeat(32) } },
  });
  const mem = new Uint8Array(tv.memory.buffer);
  for (let i = 0; i < 256; i += 1) {
    assert.equal(mem[i], 0, "scratch byte " + i + " must be scrubbed to 0");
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

test("differential parity: data-archive export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-archive exported functions agree with packages-ts dist on probe inputs", () => {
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

test("host adapter has 0 imports from packages-ts and 0 JS regex literals", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
    const stripped = text.replace(/\/\/.*$/gm, "").replace(/`[^`]*`|"[^"]*"|'[^']*'/g, "");
    assert.equal(/\/[^/*\n]+\//.test(stripped), false, f + " must not contain JS regex literals");
    assert.equal(stripped.includes("RegExp"), false, f + " must not use RegExp");
  }
});

test("differential parity: legacy data-archive test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-archive", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
