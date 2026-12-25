import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-ai/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-ai", "tests");

const LEGACY_TEST_FILES = [
  "ai-contracts.test.mjs",
  "ai-report-explanation.test.mjs",
];

test("ai WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.ai.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["ai_inference_policy", "ai_review_policy", "ai_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("ai WASM K3 fail-closed verdicts", () => {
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
});

function isUnknownSentinel(v) {
  return v !== null && typeof v === "object" && v.kind === "K3_UNKNOWN";
}

// Structural/semantic comparison: typed UNKNOWN sentinels compare by kind (each
// implementation owns its canonical sentinel object), functions compare by name,
// everything else compares with deepStrictEqual semantics.
function normalize(v, seen = new Map()) {
  if (isUnknownSentinel(v)) return { __k3: "K3_UNKNOWN", frozen: Object.isFrozen(v) };
  if (typeof v === "function") return { __fn: v.name };
  if (v === null || typeof v !== "object") return typeof v === "number" && Number.isNaN(v) ? { __nan: true } : v;
  if (seen.has(v)) return seen.get(v);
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

function differential(name, argSets) {
  test("differential parity: ai " + name, () => {
    assert.equal(typeof fungi[name], "function", name + " exported by host");
    assert.equal(typeof legacy[name], "function", name + " exported by legacy");
    for (const args of argSets) {
      assert.deepEqual(outcome(fungi[name], args), outcome(legacy[name], args), name + " " + JSON.stringify(args, (_, x) => typeof x === "bigint" ? String(x) : x));
    }
  });
}

export { differential, normalize, outcome };

test("differential parity: ai export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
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

test("differential parity: legacy ai test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "ai", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});

test("ai host reuses @galerina/core-helpers and keeps host hygiene", () => {
  const k3 = fs.readFileSync(path.join(HOST_DIR, "_k3.mjs"), "utf8");
  assert.equal(k3.includes("../../core-helpers/host/index.mjs"), true, "_k3.mjs imports core-helpers");
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(/\bnew\s+Set\b/.test(text), false, f + " must not construct Sets");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
    assert.equal(/AI_REPORT_TOKEN|AI_SHA256|AI_LOCAL_SOURCES/.test(text), false, f + " must not retain JS token regexes or vocabulary Sets");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
  }
});

test("ai sources are clean UTF-8 without BOM or control bytes", () => {
  const root = path.resolve(HERE, "..");
  for (const dir of ["src", "host", "tests", "wasm"]) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      if (f.endsWith(".wasm")) continue;
      const buf = fs.readFileSync(path.join(root, dir, f));
      assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, f + " BOM");
      for (const byte of buf) {
        assert.equal(byte < 32 && byte !== 9 && byte !== 10 && byte !== 13, false, f + " control byte " + byte);
      }
      new TextDecoder("utf-8", { fatal: true }).decode(buf);
    }
  }
});

test("ai token validators decide report tokens, digests, and local sources", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const enc = new TextEncoder();
  const mem = new Uint8Array(tv.memory.buffer);
  const call = (fn, s) => {
    const bytes = enc.encode(s);
    mem.set(bytes, 0);
    const v = tv[fn](0, bytes.length);
    mem.fill(0, 0, bytes.length);
    return v;
  };
  for (const ok of ["a", "security.audit", "a-b", "a.b.c.d.e.f.g.h", "a0.b1"]) assert.equal(call("isAiReportTokenK3", ok), 1, ok);
  for (const bad of ["", "A", "1a", ".a", "a.", "a..b", "a-", "a.b.c.d.e.f.g.h.i", "a_b", "abc\n"]) assert.equal(call("isAiReportTokenK3", bad), -1, JSON.stringify(bad));
  assert.equal(call("isAiReportDigestK3", "sha256:" + "c".repeat(64)), 1);
  assert.equal(call("isAiReportDigestK3", "sha256:" + "C".repeat(64)), -1);
  assert.equal(call("isLocalModelSourceK3", "local-file"), 1);
  assert.equal(call("isLocalModelSourceK3", "constructor"), -1);
  assert.equal(call("isLocalModelSourceK3", "__proto__"), -1);
  assert.equal(tv.aiReviewAdmissionK3 === undefined, true);
  assert.equal(fungi.wasmModules.reviewPolicy.aiReviewAdmissionK3(0), 1);
  assert.equal(fungi.wasmModules.reviewPolicy.aiReviewAdmissionK3(2), -1);
  assert.equal(fungi.wasmModules.reviewPolicy.aiReviewAdmissionK3(-1), 0);
});

test("ai scratch memory is scrubbed after host calls", () => {
  const model = { name: "m", format: "gguf", source: "local-file", capabilities: [], safetyPolicy: { outputTrust: "untrusted", allowSecurityDecisions: false } };
  const D = "sha256:" + "c".repeat(64);
  fungi.validateAiReportExplanationRequest({ reportKind: "security.audit", reportDigest: D, sections: [{ id: "findings", text: "x" }], audience: "owner", maxSummaryChars: 20, network: "denied" }, model);
  fungi.admitAiReportExplanation({ reportDigest: D, summary: "\u00a0ok", citedSections: ["findings"], outputTrust: "untrusted", advisoryOnly: true, changesVerdict: false }, { reportKind: "a", reportDigest: D, sections: [{ id: "findings", text: "x" }], audience: "developer", maxSummaryChars: 20, network: "denied" }, model);
  fungi.validateAiInferenceRequest({ model: { ...model, capabilities: [{ task: "summarisation", maxContextTokens: 10, maxOutputTokens: 10, supportedTargets: ["cpu.generic"] }], safetyPolicy: { ...model.safetyPolicy, requireHumanReviewForHighImpact: true, logPrompts: false, redactSecretsFromPrompts: true } }, prompt: { input: "\u3000hello" }, task: "summarisation", targetPreference: ["cpu.generic"], options: { maxOutputTokens: 1, contextTokens: 1, timeoutMs: 1 } });
  for (const name of ["tokenValidators", "inferencePolicy", "reviewPolicy"]) {
    const mem = new Uint8Array(fungi.wasmModules[name].memory.buffer, 0, 65536);
    assert.equal(mem.every((byte) => byte === 0), true, name + " scratch memory must be scrubbed");
  }
});

test("ai differential parity: hostile prompt trim and remote includes keep legacy errors", () => {
  const req = { model: { name: "m", capabilities: [], safetyPolicy: {} }, prompt: { input: 5 }, task: "x", targetPreference: [], options: { maxOutputTokens: 1, contextTokens: 1, timeoutMs: 1 } };
  assert.deepEqual(outcome(fungi.validateAiInferenceRequest, [req]), outcome(legacy.validateAiInferenceRequest, [req]));
  const req2 = { ...req, prompt: { input: "ok" }, targetPreference: null, allowNetwork: false };
  assert.deepEqual(outcome(fungi.validateAiInferenceRequest, [req2]), outcome(legacy.validateAiInferenceRequest, [req2]));
  const req3 = { ...req, prompt: { input: "ok" }, targetPreference: "remote", allowNetwork: false };
  assert.deepEqual(outcome(fungi.validateAiInferenceRequest, [req3]), outcome(legacy.validateAiInferenceRequest, [req3]));
});
