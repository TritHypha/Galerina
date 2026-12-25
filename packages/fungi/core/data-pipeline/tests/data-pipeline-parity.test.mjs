import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3 } from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-pipeline/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-pipeline", "tests");

const LEGACY_TEST_FILES = [
  "pipeline-contracts.test.mjs"
];

test("data-pipeline WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-pipeline.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_pipeline_contract_policy", "data_pipeline_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-pipeline WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datapipelineContractAdmissionK3;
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

test("differential parity: data-pipeline export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-pipeline exported functions agree with packages-ts dist on probe inputs", () => {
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

const goodStage = (name, inputType, outputType) => ({
  name,
  transform: { name: name + "-t", inputType, outputType },
  backpressure: { maxInFlight: 64, onSaturation: "block", blockTimeoutMs: 5000 },
});
const goodPipeline = {
  name: "events-ingest",
  source: { name: "events-queue", kind: "queue" },
  stages: [goodStage("decode", "Bytes", "Event"), goodStage("enrich", "Event", "EnrichedEvent")],
  checkpoint: { intervalItems: 500, store: "checkpoint-store" },
  budgets: { memoryBytes: 1024, timeoutMs: 60000 },
  quarantine: { destination: "events-dlq", maxItems: 10000 },
};

test("data-pipeline WASM contract policy: Int64 bounds, positive finite bounds, composed K3 policies", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(-1), 1);
  assert.equal(cp.isK3Verdict(2), 0);
  assert.equal(cp.datapipelineContractAdmissionK3(0), 1);
  for (const [safe, v, want] of [[1, 1n, 1], [1, 0n, -1], [1, -5n, -1], [0, 9n, -1], [2, 1n, 0], [1, 9007199254740991n, 1]]) {
    assert.equal(cp.isPositiveSafeI64K3(safe, v), want, "pos " + safe + " " + v);
  }
  for (const [safe, v, want] of [[1, 0n, 1], [1, 7n, 1], [1, -1n, -1], [0, 0n, -1], [3, 0n, 0]]) {
    assert.equal(cp.isNonNegativeSafeI64K3(safe, v), want, "nonneg " + safe + " " + v);
  }
  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 2n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.isZeroLengthK3(2, 0n), 0);
  // isPositiveFiniteK3(greaterThanZeroFlag, finiteFlag)
  assert.equal(cp.isPositiveFiniteK3(1, 1), 1);
  assert.equal(cp.isPositiveFiniteK3(0, 1), -1);
  assert.equal(cp.isPositiveFiniteK3(1, 0), -1);
  assert.equal(cp.isPositiveFiniteK3(0, 0), -1);
  assert.equal(cp.isPositiveFiniteK3(2, 1), 0);
  assert.equal(cp.isPositiveFiniteK3(1, -1), 0);
  // maxBackoffBelowK3(presentFlag, lessThanFlag)
  assert.equal(cp.maxBackoffBelowK3(0, 1), -1);
  assert.equal(cp.maxBackoffBelowK3(1, 1), 1);
  assert.equal(cp.maxBackoffBelowK3(1, 0), -1);
  assert.equal(cp.maxBackoffBelowK3(5, 0), 0);
  assert.equal(cp.maxBackoffBelowK3(1, 3), 0);
  // blockTimeoutUnexpectedK3(nonBlockingK3, hasTimeoutFieldFlag)
  assert.equal(cp.blockTimeoutUnexpectedK3(1, 1), 1);
  assert.equal(cp.blockTimeoutUnexpectedK3(1, 0), -1);
  assert.equal(cp.blockTimeoutUnexpectedK3(-1, 1), -1);
  assert.equal(cp.blockTimeoutUnexpectedK3(0, 1), 0);
  assert.equal(cp.blockTimeoutUnexpectedK3(1, 2), 0);
  assert.equal(cp.blockTimeoutUnexpectedK3(4, 1), 0);
  // quarantineInvalidK3(destinationBlankFlag, maxItemsPositiveK3)
  assert.equal(cp.quarantineInvalidK3(1, -1), 1);
  assert.equal(cp.quarantineInvalidK3(0, 1), -1);
  assert.equal(cp.quarantineInvalidK3(0, -1), 1);
  assert.equal(cp.quarantineInvalidK3(0, 0), 0);
  assert.equal(cp.quarantineInvalidK3(2, 1), 0);
  // batchBoundInvalidK3(maxItemsPositiveK3, maxDelayPositiveFiniteK3)
  assert.equal(cp.batchBoundInvalidK3(1, 1), -1);
  assert.equal(cp.batchBoundInvalidK3(-1, 1), 1);
  assert.equal(cp.batchBoundInvalidK3(1, -1), 1);
  assert.equal(cp.batchBoundInvalidK3(0, 1), 0);
  assert.equal(cp.batchBoundInvalidK3(1, 0), 0);
  // stageTypeMismatchK3(indexPositiveFlag, previousPresentFlag, typesEqualK3)
  assert.equal(cp.stageTypeMismatchK3(0, 1, -1), -1);
  assert.equal(cp.stageTypeMismatchK3(1, 0, -1), -1);
  assert.equal(cp.stageTypeMismatchK3(1, 1, 1), -1);
  assert.equal(cp.stageTypeMismatchK3(1, 1, -1), 1);
  assert.equal(cp.stageTypeMismatchK3(1, 1, 0), 0);
  assert.equal(cp.stageTypeMismatchK3(2, 1, 1), 0);
  // failuresNotQuarantinedK3(failedSafeFlag, failedCount, quarantinedSafeFlag, quarantinedCount)
  assert.equal(cp.failuresNotQuarantinedK3(1, 5n, 1, 2n), 1);
  assert.equal(cp.failuresNotQuarantinedK3(1, 5n, 1, 5n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(1, 5n, 1, 9n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(1, 0n, 1, 0n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(0, 5n, 1, 2n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(1, 5n, 0, 2n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(1, -5n, 1, -9n), -1);
  assert.equal(cp.failuresNotQuarantinedK3(2, 5n, 1, 2n), 0);
  assert.equal(cp.failuresNotQuarantinedK3(1, 9007199254740991n, 1, 0n), 1);
  assert.equal(cp.unquarantinedFailureCount(5n, 2n), 3n);
  assert.equal(cp.unquarantinedFailureCount(9007199254740991n, 0n), 9007199254740991n);
  assert.equal(cp.unquarantinedFailureCount(-1n, 0n), 0n);
});

test("data-pipeline WASM token validators: closed vocabularies, prototype immunity, saturation arms, severity, trim set", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const v = (fn, s) => callByteValidator(tv, fn, s);
  const vocab = {
    classifyPipelineSourceKind: ["file", "queue", "database", "http", "memory"],
    classifySaturationBehaviour: ["block", "shed_oldest", "fail"],
  };
  for (const [fn, words] of Object.entries(vocab)) {
    words.forEach((w, i) => assert.equal(v(fn, w), i + 1, fn + " " + w));
    for (const bad of ["", "constructor", "toString", "__proto__", "valueOf", "hasOwnProperty", "prototype", "Block", " block", "shed-oldest"]) {
      assert.equal(v(fn, bad), -1, fn + " " + JSON.stringify(bad));
    }
    for (const w of words) assert.equal(v(fn, w + "\u0000"), -1, fn + " NUL suffix");
  }
  assert.equal(v("isKnownPipelineSourceKindK3", "memory"), 1);
  assert.equal(v("isKnownPipelineSourceKindK3", "carrier_pigeon"), -1);
  assert.equal(v("isKnownSaturationBehaviourK3", "shed_oldest"), 1);
  assert.equal(v("isKnownSaturationBehaviourK3", "hope"), -1);
  assert.equal(v("isBlockSaturationK3", "block"), 1);
  assert.equal(v("isBlockSaturationK3", "fail"), -1);
  assert.equal(v("isNonBlockingSaturationK3", "fail"), 1);
  assert.equal(v("isNonBlockingSaturationK3", "shed_oldest"), 1);
  assert.equal(v("isNonBlockingSaturationK3", "block"), -1);
  assert.equal(v("isNonBlockingSaturationK3", "hope"), -1);
  assert.equal(v("isWarningSeverityK3", "warning"), 1);
  assert.equal(v("isWarningSeverityK3", "error"), -1);
  assert.equal(v("isWarningSeverityK3", "constructor"), -1);
  assert.equal(callByteValidator(tv, "classifyPipelineSourceKind", 5), -1);
  assert.equal(callByteValidator(tv, "classifyPipelineSourceKind", "x".repeat(70000)), -1);
  assert.equal(tv.classifyPipelineSourceKind(-1, 3), 0);
  assert.equal(tv.classifyPipelineSourceKind(0, -1), 0);
  assert.equal(tv.classifyPipelineSourceKind(0, 70000), 0);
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
  assert.equal(callTwoStringEqualK3(tv, "Event", "Event"), 1);
  assert.equal(callTwoStringEqualK3(tv, "Event", "event"), -1);
  assert.equal(callTwoStringEqualK3(tv, "\ud800", "\ud801"), -1);
  assert.equal(callTwoStringEqualK3(tv, "\ud800", "\ufffd"), -1);
  assert.equal(callTwoStringEqualK3(tv, "\ud800", "\ud800"), 1);
  assert.equal(callTwoStringEqualK3(tv, "a".repeat(70000), "a".repeat(70000)), 1);
});

test("data-pipeline public API: prototype-like names, Unicode whitespace, hostile trim receivers, finite bounds, SameValueZero duplicates", () => {
  for (const proto of ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"]) {
    assert.deepEqual(codes(fungi.validateBackpressurePolicy({ maxInFlight: 1, onSaturation: proto })), ["Galerina_DATA_PIPELINE_SATURATION_MODE_UNKNOWN"], proto);
    assert.deepEqual(codes(fungi.validatePipelineDefinition({ ...goodPipeline, source: { name: "s", kind: proto } })), ["Galerina_DATA_PIPELINE_SOURCE_KIND_UNKNOWN"], proto);
  }
  assert.deepEqual(codes(fungi.validateCheckpointPolicy({ intervalItems: 1, store: "\u00a0\u3000" })), ["Galerina_DATA_PIPELINE_CHECKPOINT_STORE_REQUIRED"]);
  assert.deepEqual(codes(fungi.validateQuarantinePolicy({ destination: "\ufeff", maxItems: 1 })), ["Galerina_DATA_PIPELINE_QUARANTINE_INVALID"]);
  assert.deepEqual(codes(fungi.validatePipelineDefinition({ ...goodPipeline, name: "\u2028", source: { name: "\u1680", kind: "queue" } })), ["Galerina_DATA_PIPELINE_NAME_REQUIRED", "Galerina_DATA_PIPELINE_SOURCE_NAME_REQUIRED"]);
  assert.deepEqual(codes(fungi.validatePipelineStage({ ...goodStage("\u2003", "Bytes", "Event") })), ["Galerina_DATA_PIPELINE_STAGE_NAME_REQUIRED"]);
  assert.deepEqual(codes(fungi.validatePipelineStage({ ...goodStage("s", "\u200b", "Event") })), []);
  assert.deepEqual(codes(fungi.createPipelineReport({ pipeline: "\u202f", processedCount: 0, failedCount: 0, quarantinedCount: 0, checkpointCount: 0 }).diagnostics), ["Galerina_DATA_PIPELINE_NAME_REQUIRED"]);

  assert.throws(() => fungi.validateCheckpointPolicy({ intervalItems: 1, store: 5 }), { name: "TypeError", message: "policy.store.trim is not a function" });
  assert.throws(() => fungi.validateQuarantinePolicy({ destination: {}, maxItems: 1 }), { name: "TypeError", message: "policy.destination.trim is not a function" });
  assert.throws(() => fungi.validatePipelineStage({ ...goodStage("s", "E", "E"), name: 1 }), { name: "TypeError", message: "stage.name.trim is not a function" });
  assert.throws(() => fungi.validatePipelineStage({ ...goodStage("s", 1, 2) }), { name: "TypeError", message: "stage.transform.inputType.trim is not a function" });
  assert.throws(() => fungi.validatePipelineStage({ ...goodStage("s", "E", 2) }), { name: "TypeError", message: "stage.transform.outputType.trim is not a function" });
  assert.throws(() => fungi.validatePipelineDefinition({ ...goodPipeline, name: null }), { name: "TypeError", message: "Cannot read properties of null (reading 'trim')" });
  assert.throws(() => fungi.createPipelineReport({ pipeline: Symbol.iterator, processedCount: 0, failedCount: 0, quarantinedCount: 0, checkpointCount: 0 }), { name: "TypeError", message: "input.pipeline.trim is not a function" });
  for (const [k, args] of [
    ["validateCheckpointPolicy", [{ intervalItems: 1, store: 5 }]],
    ["validatePipelineDefinition", [{ ...goodPipeline, source: { name: undefined, kind: "queue" } }]],
    ["validatePipelineDefinition", [{ ...goodPipeline, stages: null }]],
    ["validatePipelineDefinition", [{ ...goodPipeline, stages: "ab" }]],
  ]) sameOutcome(k, args, "hostile");

  for (const backoffMs of [0, -1, NaN, Infinity, -Infinity, "5", null, undefined, 0.25, 1e308]) {
    sameOutcome("validateRetryPolicy", [{ maxAttempts: 3, backoffMs }], "backoff " + String(backoffMs));
    sameOutcome("validateRetryPolicy", [{ maxAttempts: 3, backoffMs, maxBackoffMs: 0.1 }], "maxBackoff " + String(backoffMs));
    sameOutcome("validatePipelineDefinition", [{ ...goodPipeline, budgets: { memoryBytes: 1, timeoutMs: backoffMs } }], "timeout " + String(backoffMs));
    sameOutcome("validatePipelineStage", [{ ...goodStage("s", "A", "B"), batch: { maxItems: 1, maxDelayMs: backoffMs } }], "delay " + String(backoffMs));
  }
  for (const maxBackoffMs of ["50", null, NaN, 100, 99.5, undefined]) {
    sameOutcome("validateRetryPolicy", [{ maxAttempts: 3, backoffMs: 100, maxBackoffMs }], "maxBackoffMs " + String(maxBackoffMs));
  }
  for (const onSaturation of ["block", "fail", "shed_oldest", "hope", "constructor"]) {
    for (const blockTimeoutMs of [undefined, 0, 5, "5"]) {
      const p = { maxInFlight: 4, onSaturation, ...(blockTimeoutMs === undefined ? {} : { blockTimeoutMs }) };
      sameOutcome("validateBackpressurePolicy", [p], "sat " + onSaturation);
      const hidden = { maxInFlight: 4, onSaturation };
      Object.defineProperty(hidden, "blockTimeoutMs", { value: 3, enumerable: false });
      sameOutcome("validateBackpressurePolicy", [hidden], "hidden timeout " + onSaturation);
    }
  }

  const dupNaN = { ...goodPipeline, stages: [goodStage(NaN, "A", "A"), goodStage(NaN, "A", "A")] };
  sameOutcome("validatePipelineDefinition", [dupNaN], "NaN stage names");
  const dupZero = { ...goodPipeline, stages: [goodStage(0, "A", "A"), goodStage(-0, "A", "A")] };
  sameOutcome("validatePipelineDefinition", [dupZero], "zero stage names");
  const lone = { ...goodPipeline, stages: [goodStage("a", "X", "\ud800"), goodStage("b", "\ud801", "Y")] };
  sameOutcome("validatePipelineDefinition", [lone], "lone surrogate types");
  assert.deepEqual(codes(fungi.validatePipelineDefinition(lone)), ["Galerina_DATA_PIPELINE_STAGE_TYPE_MISMATCH"]);
  const sparse = [goodStage("a", "X", "Y"), goodStage("b", "Y", "Z"), goodStage("c", "Q", "Z")];
  delete sparse[1];
  sameOutcome("validatePipelineDefinition", [{ ...goodPipeline, stages: sparse }], "sparse stages");

  const rep = fungi.createPipelineReport({ pipeline: "p", processedCount: 1, failedCount: 5, quarantinedCount: 2, checkpointCount: 0 });
  assert.deepEqual(rep.warnings, ["3 failed items were not quarantined."]);
  sameOutcome("createPipelineReport", [{ pipeline: "p", processedCount: 1, failedCount: 9007199254740991, quarantinedCount: 0, checkpointCount: 0 }], "big diff");
  sameOutcome("createPipelineReport", [{ pipeline: "p", processedCount: 1, failedCount: 5, quarantinedCount: -0, checkpointCount: 0 }], "neg zero");
});

test("data-pipeline scratch memory is scrubbed to zero after validator calls", () => {
  const tv = fungi.wasmModules.tokenValidators;
  callByteValidator(tv, "classifyPipelineSourceKind", "database");
  callByteValidator(tv, "classifySaturationBehaviour", "shed_oldest");
  callByteValidator(tv, "isWarningSeverityK3", "warning");
  isNonBlankWasmK3("scratch-secret");
  isNonBlankWasmK3("\u3000".repeat(40000) + "tail-secret");
  callTwoStringEqualK3(tv, "scratch-secret", "scratch-secret");
  fungi.validatePipelineDefinition({ ...goodPipeline, name: "scratch-secret" });
  fungi.validateCheckpointPolicy({ intervalItems: 1, store: "scratch-secret" });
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

test("differential parity: legacy data-pipeline test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-pipeline", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
