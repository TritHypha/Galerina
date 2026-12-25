import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../packages-ts/galerina-data-json/dist/index.js";
import * as legacyJsonValue from "../../../../../packages-ts/galerina-data-json/dist/json-value.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "packages-ts", "galerina-data-json", "tests");

const LEGACY_TEST_FILES = [
  "json-contracts.test.mjs",
  "json-document-bytes.test.mjs",
  "json-encode-budget.test.mjs"
];

test("data-json WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-json.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "data_json_contract_policy",
    "data_json_token_validators",
    "json_value_policy",
  ]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-json WASM K3 fail-closed verdicts", () => {
  const { tokenValidators: tv, contractPolicy: cp, jsonValuePolicy: jv } = fungi.wasmModules;

  for (const mod of Object.values(fungi.wasmModules)) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(mod.isBinaryFlag(bad), 0);
    }
  }
  for (const mod of [cp, jv]) {
    assert.equal(mod.conditionVerdictK3(1), 1);
    assert.equal(mod.conditionVerdictK3(0), -1);
    for (const bad of [-1, 2, 9, -2147483648]) {
      assert.equal(mod.conditionVerdictK3(bad), 0);
    }
  }

  // Contract policy flows
  assert.equal(cp.datajsonContractAdmissionK3(0), 1);
  assert.equal(cp.datajsonContractAdmissionK3(1), -1);
  assert.equal(cp.datajsonContractAdmissionK3(-1), 0);
  assert.equal(cp.isPositiveI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveI64K3(0, 5n), -1);
  assert.equal(cp.isPositiveI64K3(2, 5n), 0);
  assert.equal(cp.isNonNegativeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeI64K3(9, 0n), 0);
  assert.equal(cp.memoryPolicyErrorMask(1, 1, 0, 1), 0);
  assert.equal(cp.memoryPolicyErrorMask(0, 1, 0, 1), 1);
  assert.equal(cp.memoryPolicyErrorMask(1, 0, 0, 1), 2);
  assert.equal(cp.memoryPolicyErrorMask(0, 0, 1, 0), 7);
  assert.equal(cp.memoryPolicyErrorMask(2, 1, 0, 1), -1);
  assert.equal(cp.redactionEmptyFieldsWarningK3(1, 0n), 1);
  assert.equal(cp.redactionEmptyFieldsWarningK3(1, 2n), -1);
  assert.equal(cp.redactionEmptyFieldsWarningK3(0, 0n), -1);
  assert.equal(cp.redactionEmptyFieldsWarningK3(1, -1n), 0);
  assert.equal(cp.archiveRedactionDeclaredK3(1), 1);
  assert.equal(cp.archiveRedactionDeclaredK3(0), -1);
  assert.equal(cp.archiveRedactionDeclaredK3(3), 0);
  assert.equal(cp.schemaFieldErrorMask(1, 0, 1), 0);
  assert.equal(cp.schemaFieldErrorMask(0, 1, 0), 1);
  assert.equal(cp.schemaFieldErrorMask(1, 1, 0), 6);
  assert.equal(cp.schemaFieldErrorMask(2, 0, 1), -1);

  // JSON value policy flows
  assert.equal(jv.jsonTaintJoinK3(0, 0), -1);
  assert.equal(jv.jsonTaintJoinK3(1, 0), 1);
  assert.equal(jv.jsonTaintJoinK3(0, 1), 1);
  assert.equal(jv.jsonTaintJoinK3(1, 1), 1);
  for (const bad of [-1, 2, 9, -2147483648]) {
    assert.equal(jv.jsonTaintJoinK3(bad, 0), 0);
    assert.equal(jv.jsonTaintJoinK3(0, bad), 0);
  }
  assert.equal(jv.jsonValueAdmissionK3(0), 1);
  assert.equal(jv.jsonValueAdmissionK3(2), -1);
  assert.equal(jv.jsonValueAdmissionK3(-1), 0);
  assert.equal(jv.maxEncodeDepth(), 64);
  assert.equal(jv.maxEncodeBytes(), 1048576);
  assert.equal(jv.maxEncodeNodes(), 100000);
  assert.equal(jv.parseDepthAdmissionK3(1n, 8n), 1);
  assert.equal(jv.parseDepthAdmissionK3(9n, 8n), -1);
  assert.equal(jv.parseDepthAdmissionK3(0n, 8n), 0);
  assert.equal(jv.parseNodeBudgetAdmissionK3(5n, 5n), 1);
  assert.equal(jv.parseNodeBudgetAdmissionK3(6n, 5n), -1);
  assert.equal(jv.parseNodeBudgetAdmissionK3(0n, 5n), 0);
  assert.equal(jv.parseDocumentBytesAdmissionK3(0n, 16n), 1);
  assert.equal(jv.parseDocumentBytesAdmissionK3(17n, 16n), -1);
  assert.equal(jv.parseDocumentBytesAdmissionK3(-1n, 16n), 0);
  assert.equal(jv.parseStringBytesAdmissionK3(10n, 0, 0n), 1);
  assert.equal(jv.parseStringBytesAdmissionK3(10n, 1, 10n), 1);
  assert.equal(jv.parseStringBytesAdmissionK3(11n, 1, 10n), -1);
  assert.equal(jv.parseStringBytesAdmissionK3(10n, 2, 10n), 0);
  assert.equal(jv.documentFastPathClassify(10n, 30n), 1);
  assert.equal(jv.documentFastPathClassify(11n, 30n), 2);
  assert.equal(jv.documentFastPathClassify(31n, 30n), -1);
  assert.equal(jv.documentFastPathClassify(-1n, 30n), 0);
  assert.equal(jv.encodeDepthAdmissionK3(64n), 1);
  assert.equal(jv.encodeDepthAdmissionK3(65n), -1);
  assert.equal(jv.encodeDepthAdmissionK3(0n), 0);
  assert.equal(jv.encodeNodeAdmissionK3(100000n), 1);
  assert.equal(jv.encodeNodeAdmissionK3(100001n), -1);
  assert.equal(jv.encodeByteBudgetTakeI64(100n, 40n), 60n);
  assert.equal(jv.encodeByteBudgetTakeI64(100n, 101n), -1n);
  assert.equal(jv.encodeByteBudgetTakeI64(2000000n, 1n), -1n);
  assert.equal(jv.encodeFinalOutputAdmissionK3(1048576n), 1);
  assert.equal(jv.encodeFinalOutputAdmissionK3(1048577n), -1);
  assert.equal(jv.encodeStringLowerBoundK3(10n, 12n), 1);
  assert.equal(jv.encodeStringLowerBoundK3(11n, 12n), -1);

  // Token validator flows
  assert.equal(callByteValidator(tv, "isKnownDecodeModeK3", "document"), 1);
  assert.equal(callByteValidator(tv, "isKnownDecodeModeK3", "stream"), 1);
  assert.equal(callByteValidator(tv, "isKnownDecodeModeK3", "json_lines"), 1);
  assert.equal(callByteValidator(tv, "isKnownDecodeModeK3", "ndjson"), -1);
  assert.equal(tv.isKnownDecodeModeK3(0, -1), 0);

  for (const k of ["object", "array", "string", "number", "integer", "boolean", "null"]) {
    assert.equal(callByteValidator(tv, "isKnownSchemaKindK3", k), 1);
  }
  assert.equal(callByteValidator(tv, "isKnownSchemaKindK3", "float"), -1);
  assert.equal(callByteValidator(tv, "isValidJsonPointerK3", "/a/b"), 1);
  assert.equal(callByteValidator(tv, "isValidJsonPointerK3", ""), -1);
  assert.equal(callByteValidator(tv, "isValidJsonPointerK3", "a/b"), -1);

  assert.equal(callByteValidator(tv, "isNonBlankTrimmedK3", "  \t\n\r  "), -1);
  assert.equal(callByteValidator(tv, "isNonBlankTrimmedK3", "\u00A0\uFEFF"), -1);
  assert.equal(callByteValidator(tv, "isNonBlankTrimmedK3", " x "), 1);

  assert.equal(callByteValidator(tv, "isFourHexDigitsK3", "09aF"), 1);
  assert.equal(callByteValidator(tv, "isFourHexDigitsK3", "09gF"), -1);
  assert.equal(callByteValidator(tv, "isFourHexDigitsK3", "09a"), -1);

  assert.equal(callByteValidator(tv, "isUtf8BomPrefixK3", "\uFEFF{}"), 1);
  assert.equal(callByteValidator(tv, "isUtf8BomPrefixK3", "{}"), -1);

  assert.equal(callByteValidator(tv, "validateJsonLiteralK3", "null", 1), 1);
  assert.equal(callByteValidator(tv, "validateJsonLiteralK3", "true", 2), 1);
  assert.equal(callByteValidator(tv, "validateJsonLiteralK3", "false", 3), 1);
  assert.equal(callByteValidator(tv, "validateJsonLiteralK3", "fals", 3), -1);
  assert.equal(tv.validateJsonLiteralK3(0, 4, 9), 0);

  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "0"), 1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "-1"), 1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "9007199254740991"), 1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "-9007199254740991"), 1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "9007199254740992"), -1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "-0"), -1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "01"), -1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "1.5"), -1);
  assert.equal(callByteValidator(tv, "validateJsonIntegerTokenK3", "1e2"), -1);
  assert.equal(tv.validateJsonIntegerTokenK3(0, -1), 0);

  assert.equal(callTwoStringEqualK3(tv, "secret-key", "secret-key"), 1);
  assert.equal(callTwoStringEqualK3(tv, "secret-key", "secret-kez"), -1);

  assert.equal(tv.encodedCharByteCost(34, 0), 2);
  assert.equal(tv.encodedCharByteCost(1, 0), 6);
  assert.equal(tv.encodedCharByteCost(65, 0), 1);
  assert.equal(tv.encodedCharByteCost(0xd83d, 1), 4);
  assert.equal(tv.encodedCharByteCost(-1, 0), -1);
  assert.equal(tv.utf8ByteLengthOfCodeUnit(0x7f, 0), 1);
  assert.equal(tv.utf8ByteLengthOfCodeUnit(0x7ff, 0), 2);
  assert.equal(tv.utf8ByteLengthOfCodeUnit(0x800, 0), 3);
  assert.equal(tv.utf8ByteLengthOfCodeUnit(0xd83d, 1), 4);
});

test("data-json WASM linear scratch memory is scrubbed to zero after calls", () => {
  const tv = fungi.wasmModules.tokenValidators;
  assert.equal(callByteValidator(tv, "isKnownDecodeModeK3", "document"), 1);
  assert.equal(callTwoStringEqualK3(tv, "alpha-sensitive-token", "alpha-sensitive-token"), 1);
  assert.equal(isNonBlankWasmK3("   sensitive-payload-123   "), 1);
  const parsed = fungi.parseJsonValue('{"k":"sensitive-json-value","n":42}', {
    memory: { maxDepth: 8, maxDocumentBytes: 1024 },
  });
  assert.equal(parsed.ok, true);
  const encoded = fungi.encodeJsonValue(parsed.value);
  assert.equal(encoded.ok, true);

  const mem = new Uint8Array(tv.memory.buffer);
  let nonZero = 0;
  for (let i = 0; i < mem.length; i++) {
    if (mem[i] !== 0) nonZero += 1;
  }
  assert.equal(nonZero, 0, "tokenValidators linear memory must be fully scrubbed after calls");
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

const PROBES = [
  undefined, null, true, false, 0, 1, -1, 1.5, "", " ", "public", "secret", "tainted", "clean",
  [], [""], {}, { kind: "null" }, { kind: "object", fields: [] },
  { maxDocumentBytes: 1, maxBufferBytes: 1, maxConcurrentStreams: 1 },
  { entries: [] }, { entries: [], generatedAt: "2026-01-01T00:00:00.000Z" },
];

test("differential parity: data-json export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
  for (const k of Object.keys(legacyJsonValue)) {
    assert.equal(k in fungi, true, "json-value export " + k);
  }
});

test("differential parity: data-json exported functions agree with packages-ts dist on probe inputs", () => {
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

test("differential parity: legacy data-json test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-json", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
