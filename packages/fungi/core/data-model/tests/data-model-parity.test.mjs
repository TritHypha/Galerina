import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as k3host from "../host/_k3.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-model/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-model", "tests");

const LEGACY_TEST_FILES = [
  "model-contracts.test.mjs"
];

test("data-model WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-model.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_model_contract_policy", "data_model_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-model WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datamodelContractAdmissionK3;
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

test("differential parity: data-model export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-model exported functions agree with packages-ts dist on probe inputs", () => {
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


const userModel = {
  name: "User",
  storage: { kind: "table", name: "users" },
  fields: [
    { name: "id", type: "uuid", classification: "public", nullable: false },
    { name: "email", type: "string", classification: "pii", nullable: false },
    { name: "password", type: "string", classification: "secret", nullable: false, secretStorage: "hashed" },
    { name: "loginCount", type: "integer", classification: "internal", nullable: false },
  ],
  keys: [
    { kind: "primary", fields: ["id"] },
    { kind: "unique", fields: ["email"] },
  ],
  permissions: [{ role: "admin", actions: ["read", "create", "update", "delete"] }],
};

function sameOutcome(fn, args, label) {
  assert.deepEqual(outcome(fungi[fn], args), outcome(legacy[fn], args), label);
}

test("data-model WASM contract policy: secret storage, optional refs, zero lengths, primary-key cardinality", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(0), 1);
  assert.equal(cp.isK3Verdict(-2), 0);
  assert.equal(cp.isK3Verdict(7), 0);
  // secretPlaintextK3(isSecretK3, storagePresent, storageKnownK3)
  assert.equal(cp.secretPlaintextK3(-1, 0, -1), -1);
  assert.equal(cp.secretPlaintextK3(-1, 1, 1), -1);
  assert.equal(cp.secretPlaintextK3(1, 0, -1), 1);
  assert.equal(cp.secretPlaintextK3(1, 0, 1), 1);
  assert.equal(cp.secretPlaintextK3(1, 1, 1), -1);
  assert.equal(cp.secretPlaintextK3(1, 1, -1), 1);
  assert.equal(cp.secretPlaintextK3(1, 1, 0), 0);
  assert.equal(cp.secretPlaintextK3(0, 1, 1), 0);
  assert.equal(cp.secretPlaintextK3(1, 2, 1), 0);
  assert.equal(cp.secretPlaintextK3(1, 1, 5), 0);
  // optionalRefInvalidK3(refPresent, refNonBlankK3)
  assert.equal(cp.optionalRefInvalidK3(0, -1), -1);
  assert.equal(cp.optionalRefInvalidK3(0, 0), -1);
  assert.equal(cp.optionalRefInvalidK3(1, 1), -1);
  assert.equal(cp.optionalRefInvalidK3(1, -1), 1);
  assert.equal(cp.optionalRefInvalidK3(1, 0), 0);
  assert.equal(cp.optionalRefInvalidK3(3, 1), 0);
  assert.equal(cp.optionalRefInvalidK3(1, 4), 0);
  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 3n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.isZeroLengthK3(2, 0n), 0);
  assert.equal(cp.primaryKeyMissingK3(1, 0n), 1);
  assert.equal(cp.primaryKeyMissingK3(1, 1n), -1);
  assert.equal(cp.primaryKeyMissingK3(1, 2n), -1);
  assert.equal(cp.primaryKeyMissingK3(0, 0n), 0);
  assert.equal(cp.primaryKeyMissingK3(1, -1n), 0);
  assert.equal(cp.primaryKeyDuplicateK3(1, 2n), 1);
  assert.equal(cp.primaryKeyDuplicateK3(1, 1n), -1);
  assert.equal(cp.primaryKeyDuplicateK3(1, 0n), -1);
  assert.equal(cp.primaryKeyDuplicateK3(0, 2n), 0);
  assert.equal(cp.primaryKeyDuplicateK3(1, 9007199254740993n), 1);
});

test("data-model WASM token validators: closed vocabularies, prototype immunity, response safety, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const v = (fn, s) => callByteValidator(tv, fn, s);
  const vocab = {
    classifyModelFieldClassification: ["public", "internal", "pii", "secret"],
    classifyModelFieldType: ["string", "integer", "float", "boolean", "timestamp", "uuid", "json", "binary"],
    classifySecretStorageMode: ["hashed", "encrypted", "external_ref"],
    classifyModelKeyKind: ["primary", "unique"],
    classifyStorageKind: ["table", "collection"],
    classifyModelPermissionAction: ["read", "create", "update", "delete"],
  };
  for (const [fn, words] of Object.entries(vocab)) {
    words.forEach((w, i) => assert.equal(v(fn, w), i + 1, fn + " " + w));
    for (const bad of ["", "constructor", "toString", "__proto__", "valueOf", "hasOwnProperty", "Public", " public", "plaintext", "prototype"]) {
      assert.equal(v(fn, bad), -1, fn + " " + JSON.stringify(bad));
    }
    for (const w of words) {
      assert.equal(v(fn, w + "\u0000"), -1, fn + " NUL suffix");
      assert.equal(v(fn, w.toUpperCase()), w === w.toUpperCase() ? v(fn, w) : -1, fn + " upper " + w);
    }
  }
  assert.equal(v("isKnownModelFieldTypeK3", "uuid"), 1);
  assert.equal(v("isKnownModelFieldTypeK3", "money"), -1);
  assert.equal(v("isKnownSecretStorageModeK3", "external_ref"), 1);
  assert.equal(v("isKnownSecretStorageModeK3", "plaintext"), -1);
  assert.equal(v("isResponseSafeClassificationK3", "public"), 1);
  for (const c of ["internal", "pii", "secret", "", "Public", "constructor"]) assert.equal(v("isResponseSafeClassificationK3", c), -1, c);
  assert.equal(v("isSecretClassificationK3", "secret"), 1);
  assert.equal(v("isSecretClassificationK3", "public"), -1);
  assert.equal(v("isPrimaryKeyKindK3", "primary"), 1);
  assert.equal(v("isPrimaryKeyKindK3", "unique"), -1);
  assert.equal(tv.classifyModelFieldType(-1, 3), 0);
  assert.equal(tv.classifyModelFieldType(0, -1), 0);
  assert.equal(tv.classifyModelFieldType(0, 70000), 0);
  assert.equal(tv.isNonBlankTrimmedK3(0, -1), 0);

  const wsAll = ["\u0009", "\u000a", "\u000b", "\u000c", "\u000d", "\u0020", "\u00a0", "\u1680", "\u2000", "\u2001", "\u2002", "\u2003", "\u2004", "\u2005", "\u2006", "\u2007", "\u2008", "\u2009", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"];
  for (const w of wsAll) {
    assert.equal(isNonBlankWasmK3(w), -1, JSON.stringify(w));
    assert.equal(isNonBlankWasmK3(w + w), -1, JSON.stringify(w));
    assert.equal(isNonBlankWasmK3(w + "x" + w), 1, JSON.stringify(w));
  }
  assert.equal(isNonBlankWasmK3(wsAll.join("")), -1);
  for (const w of ["", "\u200b", "\u180e", "\u0085", "x", "\ud800"]) {
    assert.equal(isNonBlankWasmK3(w), w === "" ? -1 : 1, JSON.stringify(w));
  }
  assert.equal(isNonBlankWasmK3("\u3000".repeat(30000) + "p" + " ".repeat(1000)), 1);
  assert.equal(isNonBlankWasmK3(" ".repeat(70000)), -1);
  assert.equal(isNonBlankWasmK3("\u3000".repeat(40000)), -1);
  assert.equal(callTwoStringEqualK3(tv, "secret", "secret"), 1);
  assert.equal(callTwoStringEqualK3(tv, "secret", "Secret"), -1);
});

test("data-model public API: prototype-like names, Unicode whitespace, boxed strings, hostile trim receivers, SameValueZero duplicates", () => {
  const codes = (d) => d.map((x) => x.code);
  for (const proto of ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"]) {
    assert.deepEqual(codes(fungi.validateModelField({ name: "x", type: proto, classification: proto, nullable: true, secretStorage: proto })), ["Galerina_DATA_MODEL_FIELD_TYPE_UNKNOWN", "Galerina_DATA_MODEL_FIELD_UNCLASSIFIED"], proto);
    assert.deepEqual(codes(fungi.validateModelField({ name: "x", type: "string", classification: "secret", nullable: true, secretStorage: proto })), ["Galerina_DATA_MODEL_SECRET_PLAINTEXT"], proto);
    assert.equal(fungi.isResponseSafeClassification(proto), false, proto);
  }
  const wsModel = { ...userModel, name: "\u00a0\u3000", storage: { kind: "table", name: "\ufeff" }, archiveRef: "\u2028", retentionRef: "\u200b" };
  assert.deepEqual(codes(fungi.validateDataModel(wsModel)), ["Galerina_DATA_MODEL_NAME_REQUIRED", "Galerina_DATA_MODEL_STORAGE_NAME_REQUIRED", "Galerina_DATA_MODEL_ARCHIVE_REF_INVALID"]);
  assert.deepEqual(codes(fungi.validateModelField({ name: "\u1680\u202f", type: "string", classification: "public", nullable: true })), ["Galerina_DATA_MODEL_FIELD_NAME_REQUIRED"]);
  assert.deepEqual(codes(fungi.validateModelField({ name: new String("  "), type: "string", classification: "public", nullable: true })), ["Galerina_DATA_MODEL_FIELD_NAME_REQUIRED"]);
  assert.deepEqual(codes(fungi.validateModelField({ name: new String("ok"), type: new String("string"), classification: new String("public"), nullable: true })), ["Galerina_DATA_MODEL_FIELD_TYPE_UNKNOWN", "Galerina_DATA_MODEL_FIELD_UNCLASSIFIED"]);
  assert.equal(fungi.isResponseSafeClassification(new String("public")), false);
  assert.throws(() => fungi.validateModelField({ name: 5, type: "string", classification: "public", nullable: true }), { name: "TypeError", message: "field.name.trim is not a function" });
  sameOutcome("validateModelField", [{ name: null, type: "string", classification: "public", nullable: true }], "null name");
  assert.throws(() => legacy.validateModelField({ name: null, type: "string", classification: "public", nullable: true }), { name: "TypeError", message: "Cannot read properties of null (reading 'trim')" });
  assert.throws(() => fungi.validateDataModel({ ...userModel, name: 7 }), { name: "TypeError", message: "model.name.trim is not a function" });
  sameOutcome("validateDataModel", [{ ...userModel, storage: { kind: "table", name: undefined } }], "undefined storage name");
  assert.throws(() => legacy.validateDataModel({ ...userModel, storage: { kind: "table", name: undefined } }), { name: "TypeError", message: "Cannot read properties of undefined (reading 'trim')" });
  assert.throws(() => fungi.validateDataModel({ ...userModel, permissions: [{ role: {}, actions: [] }] }), { name: "TypeError", message: "permission.role.trim is not a function" });
  assert.throws(() => fungi.validateDataModel({ ...userModel, archiveRef: 3 }), { name: "TypeError", message: "model.archiveRef.trim is not a function" });
  sameOutcome("validateDataModel", [{ ...userModel, retentionRef: null }], "null retentionRef");
  assert.throws(() => legacy.validateDataModel({ ...userModel, retentionRef: null }), { name: "TypeError", message: "Cannot read properties of null (reading 'trim')" });

  const nan = { ...userModel, fields: [{ name: NaN, type: "string", classification: "public", nullable: true }, { name: NaN, type: "string", classification: "public", nullable: true }], keys: [{ kind: "primary", fields: [NaN] }] };
  sameOutcome("validateDataModel", [nan], "NaN names");
  const zeros = { ...userModel, fields: [{ name: 0, type: "string", classification: "public", nullable: true }, { name: -0, type: "string", classification: "public", nullable: true }], keys: [{ kind: "primary", fields: [-0] }] };
  sameOutcome("validateDataModel", [zeros], "zero names");
  const objA = {};
  const objB = {};
  const objs = { ...userModel, fields: [{ name: objA, type: "string", classification: "public", nullable: true }, { name: objB, type: "string", classification: "public", nullable: true }, { name: objA, type: "string", classification: "public", nullable: true }], keys: [{ kind: "primary", fields: [objB, {}] }] };
  sameOutcome("validateDataModel", [objs], "object names");
  // Exercise duplicate detection on string names that differ only by content.
  const dups = { ...userModel, fields: [...userModel.fields, { name: "id", type: "uuid", classification: "public", nullable: false }, { name: "email", type: "string", classification: "pii", nullable: false }], keys: [{ kind: "primary", fields: ["id"] }, { kind: "unique", fields: ["missing", "id"] }] };
  sameOutcome("validateDataModel", [dups], "duplicate names");
  assert.equal(fungi.validateDataModel(dups).filter((d) => d.code === "Galerina_DATA_MODEL_FIELD_DUPLICATE").length, 2);
});

test("differential parity: structured model corpus agrees with legacy dist", () => {
  const names = ["User", "", " ", "\u3000", "constructor", new String("x"), 4, null];
  const types = ["string", "uuid", "money", "constructor", "", undefined, 1];
  const classes = ["public", "internal", "pii", "secret", "unknown", "", "__proto__", null, undefined];
  const secrets = [undefined, "hashed", "encrypted", "external_ref", "plaintext", "constructor", ""];
  let compared = 0;
  for (const name of names) for (const type of types) for (const classification of classes) for (const secretStorage of secrets) {
    const field = { name, type, classification, nullable: false, ...(secretStorage === undefined ? {} : { secretStorage }) };
    sameOutcome("validateModelField", [field], "field " + JSON.stringify([String(name), type, classification, secretStorage]));
    sameOutcome("validateModelField", [field, "custom"], "field path");
    sameOutcome("isResponseSafeClassification", [classification], "safe " + String(classification));
    compared += 3;
  }
  const keySets = [
    [{ kind: "primary", fields: ["id"] }],
    [],
    [{ kind: "unique", fields: ["email"] }],
    [{ kind: "primary", fields: ["id"] }, { kind: "primary", fields: ["email"] }],
    [{ kind: "primary", fields: [] }],
    [{ kind: "primary", fields: ["ghost"] }],
    [{ kind: "constructor", fields: ["id"] }],
    [{ kind: "primary", fields: ["id", "ghost"] }],
  ];
  const perms = [[], [{ role: "admin", actions: ["read"] }], [{ role: "", actions: ["drop"] }], [{ role: "\u00a0", actions: ["constructor", "delete"] }]];
  for (const keys of keySets) for (const permissions of perms) for (const extraRefs of [{}, { archiveRef: "" }, { retentionRef: " " }, { archiveRef: "a", retentionRef: "r" }, { archiveRef: "\ufeff" }]) {
    const model = { ...userModel, keys, permissions, ...extraRefs };
    sameOutcome("validateDataModel", [model], "model");
    sameOutcome("listResponseSafeFields", [model], "list");
    compared += 2;
  }
  for (const fields of [[], userModel.fields, [...userModel.fields, userModel.fields[0]], [{ name: "a", type: "json", classification: "public", nullable: true }]]) {
    for (const storage of [userModel.storage, { kind: "collection", name: "c" }, { kind: "graph", name: "" }, { kind: "toString", name: "x" }]) {
      sameOutcome("validateDataModel", [{ ...userModel, fields, storage }], "fields/storage");
      sameOutcome("listResponseSafeFields", [{ ...userModel, fields, storage }], "list fields");
      compared += 2;
    }
  }
  assert.equal(compared > 1000, true);
});

test("data-model scratch memory is scrubbed to zero after validator calls", () => {
  const tv = fungi.wasmModules.tokenValidators;
  callByteValidator(tv, "classifyModelFieldType", "timestamp");
  callByteValidator(tv, "classifySecretStorageMode", "external_ref");
  callByteValidator(tv, "isResponseSafeClassificationK3", "public");
  isNonBlankWasmK3("secret-name");
  isNonBlankWasmK3("\u3000".repeat(40000) + "tail-secret");
  callTwoStringEqualK3(tv, "secret", "secret");
  fungi.validateDataModel({ ...userModel, name: "scratch-secret" });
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

test("differential parity: legacy data-model test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-model", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
