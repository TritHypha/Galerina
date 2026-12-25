import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callTwoStringEqualK3, isNonBlankWasmK3, trimWasm } from "../host/_k3.mjs";
import * as k3host from "../host/_k3.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-data-html/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-data-html", "tests");

const LEGACY_TEST_FILES = [
  "html-contracts.test.mjs"
];

test("data-html WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.data-html.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["data_html_contract_policy", "data_html_token_validators"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("data-html WASM K3 fail-closed verdicts", () => {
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
  const admit = fungi.wasmModules.contractPolicy.datahtmlContractAdmissionK3;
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

test("differential parity: data-html export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: data-html exported functions agree with packages-ts dist on probe inputs", () => {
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

test("data-html WASM contract policy: Int64 bounds, optional limits, empty allowlist, zero lengths, accumulation", () => {
  const cp = fungi.wasmModules.contractPolicy;
  assert.equal(cp.isK3Verdict(1), 1);
  assert.equal(cp.isK3Verdict(-2), 0);
  assert.equal(cp.isPositiveSafeI64K3(1, 1n), 1);
  assert.equal(cp.isPositiveSafeI64K3(1, 0n), -1);
  assert.equal(cp.isPositiveSafeI64K3(1, -5n), -1);
  assert.equal(cp.isPositiveSafeI64K3(0, 3n), -1);
  assert.equal(cp.isPositiveSafeI64K3(2, 3n), 0);
  assert.equal(cp.optionalPositiveSafeI64K3(0, 0, 0n), 1);
  assert.equal(cp.optionalPositiveSafeI64K3(1, 1, 4n), 1);
  assert.equal(cp.optionalPositiveSafeI64K3(1, 1, 0n), -1);
  assert.equal(cp.optionalPositiveSafeI64K3(1, 0, 0n), -1);
  assert.equal(cp.optionalPositiveSafeI64K3(3, 1, 1n), 0);
  assert.equal(cp.isNonNegativeSafeI64K3(1, 0n), 1);
  assert.equal(cp.isNonNegativeSafeI64K3(1, -1n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(0, 0n), -1);
  assert.equal(cp.isNonNegativeSafeI64K3(9, 0n), 0);
  assert.equal(cp.allowlistEmptyWarningK3(1, 0n, 1, 0n), 1);
  assert.equal(cp.allowlistEmptyWarningK3(1, 1n, 1, 0n), -1);
  assert.equal(cp.allowlistEmptyWarningK3(1, 0n, 1, 2n), -1);
  assert.equal(cp.allowlistEmptyWarningK3(0, 0n, 1, 0n), -1);
  assert.equal(cp.allowlistEmptyWarningK3(1, 0n, 2, 0n), 0);
  assert.equal(cp.isZeroLengthK3(1, 0n), 1);
  assert.equal(cp.isZeroLengthK3(1, 2n), -1);
  assert.equal(cp.isZeroLengthK3(0, 0n), -1);
  assert.equal(cp.addUnsafeCount(2n, 3n), 5n);
  assert.equal(cp.addUnsafeCount(9007199254740991n, 2n), 9007199254740993n);
  assert.equal(Number(cp.addUnsafeCount(9007199254740992n, 1n)), 9007199254740992);
});

test("data-html WASM token validators: vocabularies, prototype immunity, allowlist tags/attributes, trim offsets, severity", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const v = (fn, s) => callByteValidator(tv, fn, s);
  assert.equal(v("classifyHtmlParseMode", "document"), 1);
  assert.equal(v("classifyHtmlParseMode", "fragment"), 2);
  assert.equal(v("classifyHtmlExtractionTarget", "links"), 1);
  assert.equal(v("classifyHtmlExtractionTarget", "text"), 2);
  assert.equal(v("classifyHtmlExtractionTarget", "metadata"), 3);
  assert.equal(v("classifyHtmlExtractionTarget", "title"), 4);
  assert.equal(v("classifyHtmlUnsafeKind", "element"), 1);
  assert.equal(v("classifyHtmlUnsafeKind", "attribute"), 2);
  assert.equal(v("classifyHtmlUnsafeKind", "url"), 3);
  assert.equal(v("classifyHtmlUnsafeAction", "removed"), 1);
  assert.equal(v("classifyHtmlUnsafeAction", "escaped"), 2);
  assert.equal(v("classifyHtmlUnsafeAction", "kept"), -1);
  for (const fn of ["isKnownHtmlParseModeK3", "isKnownHtmlExtractionTargetK3", "isKnownHtmlUnsafeKindK3", "isKnownHtmlUnsafeActionK3"]) {
    for (const bad of ["", "constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"]) {
      assert.equal(v(fn, bad), -1, fn + " " + bad);
    }
  }
  for (const ok of ["p", "div", "scripts", "SCRIPTING"]) assert.equal(v("classifyAllowlistedTag", ok), 1, ok);
  for (const blank of ["", " ", "\t\n", "\u00a0\u3000", "\ufeff"]) assert.equal(v("classifyAllowlistedTag", blank), 2, JSON.stringify(blank));
  for (const bad of ["script", " SCRIPT ", "\u2003IfRaMe\u2028", "object", "EMBED", "base", "\ufeffBase\u00a0"]) assert.equal(v("classifyAllowlistedTag", bad), 3, JSON.stringify(bad));
  for (const ok of ["href", "title", "o", "data-on"]) assert.equal(v("classifyAllowlistedAttribute", ok), 1, ok);
  for (const blank of ["", "  ", "\u1680"]) assert.equal(v("classifyAllowlistedAttribute", blank), 2, JSON.stringify(blank));
  for (const bad of ["onclick", " ONLOAD ", "on", "\u3000OnMouseOver"]) assert.equal(v("classifyAllowlistedAttribute", bad), 3, JSON.stringify(bad));

  // Trim offsets reproduce String.prototype.trim over the full ECMAScript whitespace set.
  const wsAll = ["\u0009", "\u000a", "\u000b", "\u000c", "\u000d", "\u0020", "\u00a0", "\u1680", "\u2000", "\u2001", "\u2002", "\u2003", "\u2004", "\u2005", "\u2006", "\u2007", "\u2008", "\u2009", "\u200a", "\u2028", "\u2029", "\u202f", "\u205f", "\u3000", "\ufeff"];
  for (const w of wsAll) {
    for (const s of [w, w + w, w + "Script" + w, "x" + w, w + "x", "a" + w + "b"]) {
      assert.equal(trimWasm(s), s.trim(), JSON.stringify(s));
    }
    assert.equal(isNonBlankWasmK3(w + w), -1, JSON.stringify(w));
  }
  for (const w of ["\u200b", "\u180e", "\u0085", "x"]) {
    assert.equal(isNonBlankWasmK3(w), 1, JSON.stringify(w));
    assert.equal(trimWasm(w), w);
  }
  // Oversized inputs (beyond the 65536-byte slice bound) stay consistent with native trim.
  const big = "\u3000".repeat(30000) + "p" + " ".repeat(1000);
  assert.equal(isNonBlankWasmK3(big), 1);
  assert.equal(isNonBlankWasmK3(" ".repeat(70000)), -1);

  assert.equal(v("isWarningSeverityK3", "warning"), 1);
  assert.equal(v("isWarningSeverityK3", "error"), -1);
  assert.equal(v("isWarningSeverityK3", "Warning"), -1);
  assert.equal(callTwoStringEqualK3(tv, "script", "script"), 1);
  assert.equal(callTwoStringEqualK3(tv, "script", "Script"), -1);
});

test("data-html public API: prototype-like names, Unicode case folding, boxed strings, hostile trim receivers", () => {
  const codes = (d) => d.map((x) => x.code);
  assert.deepEqual(codes(fungi.validateHtmlParsePlan({ name: "p", mode: "constructor", maxInputBytes: 1 })), ["Galerina_DATA_HTML_PARSE_MODE_UNKNOWN"]);
  assert.deepEqual(codes(fungi.validateHtmlExtractionPlan({ source: "s", targets: ["__proto__", "toString"] })), ["Galerina_DATA_HTML_EXTRACTION_TARGET_UNKNOWN", "Galerina_DATA_HTML_EXTRACTION_TARGET_UNKNOWN"]);
  const kelvin = fungi.validateHtmlSanitizePolicy({ name: "n", allowedTags: ["\u212A"], allowedAttributes: ["\u0130n"] });
  assert.deepEqual(kelvin, []);
  const handler = fungi.validateHtmlSanitizePolicy({ name: "n", allowedTags: ["p"], allowedAttributes: ["\u00a0ON\u212A\u00a0"] });
  assert.equal(handler[0].message, 'Attribute "onk" is an event handler and may never be allowlisted.');
  const boxed = fungi.validateHtmlSanitizePolicy({ name: "n", allowedTags: [new String("  SCRIPT ")], allowedAttributes: [new String("OnClick")] });
  assert.deepEqual(codes(boxed), ["Galerina_DATA_HTML_UNSAFE_TAG_FORBIDDEN", "Galerina_DATA_HTML_EVENT_HANDLER_FORBIDDEN"]);
  assert.throws(() => fungi.validateHtmlParsePlan({ name: 5, mode: "document", maxInputBytes: 1 }), { name: "TypeError", message: "plan.name.trim is not a function" });
  assert.throws(() => fungi.validateHtmlSanitizePolicy({ name: "n", allowedTags: [7], allowedAttributes: [] }), { name: "TypeError", message: "tag.trim is not a function" });
  assert.throws(() => fungi.validateHtmlSanitizePolicy({ name: "n", allowedTags: [], allowedAttributes: [3] }), { name: "TypeError", message: "attribute.trim is not a function" });
  const rep = fungi.createHtmlProcessingReport({
    source: "s",
    policy: { name: "blank", allowedTags: [], allowedAttributes: [] },
    unsafeFindings: [
      { kind: "constructor", name: "x", action: "kept", count: 1 },
      { kind: "url", name: "y", action: "removed", count: Number.MAX_SAFE_INTEGER },
      { kind: "url", name: "z", action: "escaped", count: 2 },
    ],
  });
  assert.deepEqual(codes(rep.diagnostics), ["Galerina_DATA_HTML_ALLOWLIST_EMPTY", "Galerina_DATA_HTML_UNSAFE_KIND_UNKNOWN", "Galerina_DATA_HTML_UNSAFE_ACTION_INVALID"]);
  assert.equal(rep.unsafeTotal, 9007199254740994);
  assert.deepEqual(rep.warnings, ["HTML sanitize allowlist is empty; the policy is valid but renders nothing."]);
});

test("data-html scratch memory is scrubbed to zero after validator calls", () => {
  const tv = fungi.wasmModules.tokenValidators;
  callByteValidator(tv, "classifyAllowlistedTag", "  SCRIPT secret  ");
  callByteValidator(tv, "classifyHtmlParseMode", "document");
  trimWasm("\u00a0secret\u00a0");
  isNonBlankWasmK3("secret");
  k3host.classifyAttributeWasm("onclick");
  callTwoStringEqualK3(tv, "secret", "secret");
  const mem = new Uint8Array(tv.memory.buffer, 0, 4096);
  assert.equal(mem.every((byte) => byte === 0), true, "tokenValidators scratch memory must be scrubbed to zero");
});

test("host adapter has 0 JS regexes and 0 JS vocabulary Sets", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, f + " must not construct RegExp");
    assert.equal(/\bnew\s+Set\b/.test(text), false, f + " must not construct vocabulary Sets");
    assert.equal(/\.split\(\/|\.test\(|\.match\(\/|\.replace\(\/|\/\^/.test(text), false, f + " must not use regex literals");
  }
});

test("differential parity: legacy data-html test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "data-html", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
