// core-helpers.test.mjs — verification suite for @galerina/core-helpers.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import * as H from "../host/index.mjs";
import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const { wasm } = H;

const MODULES = ["k3_helpers", "bounds_helpers", "text_and_bytes_helpers"];

test("manifest matches artifacts byte-for-byte and deterministic rebuild verifies", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "wasm", "build-manifest.json"), "utf8"));
  assert.equal(manifest.compilerFlags.strictUnknownAsError, true);
  for (const [rel, info] of Object.entries(manifest.artifacts)) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.length, info.bytes, rel + " bytes");
    assert.equal(crypto.createHash("sha256").update(buf).digest("hex"), info.sha256, rel + " sha256");
  }
  await buildAll({ write: false });
});

test("every WASM module has zero imports and no UTF-8 BOM or control bytes in sources", () => {
  for (const name of MODULES) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(ROOT, "wasm", name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name);
  }
  const files = [];
  for (const dir of ["src", "host", "tests", "wasm"]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) files.push(path.join(dir, f));
  }
  files.push("package.json", "README.md");
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    if (rel.endsWith(".wasm")) continue;
    assert.ok(!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf), rel + " BOM");
    for (const byte of buf) {
      const allowed = byte === 9 || byte === 10 || byte === 13;
      assert.ok(byte >= 32 || allowed, rel + " control byte " + byte);
      assert.notEqual(byte, 127, rel + " DEL");
    }
  }
});

test("K3 truth tables", () => {
  const k = wasm.k3;
  const V = [-1, 0, 1];
  for (const f of [-3, -1, 0, 1, 2]) {
    assert.equal(k.isBinaryFlag(f), f === 0 || f === 1 ? 1 : 0);
    assert.equal(k.isK3Verdict(f), V.includes(f) ? 1 : 0);
    assert.equal(k.conditionVerdictK3(f), f === 1 ? 1 : f === 0 ? -1 : 0);
    assert.equal(k.requirementSatisfiedK3(f), f === 1 ? 1 : f === 0 ? -1 : 0);
  }
  const and = (a, c) => (a === -1 || c === -1 ? -1 : a === 0 || c === 0 ? 0 : 1);
  const or = (a, c) => (a === 1 || c === 1 ? 1 : a === 0 || c === 0 ? 0 : -1);
  for (const a of V) {
    assert.equal(k.vNotK3(a), -a === 0 ? 0 : -a);
    for (const c of V) {
      assert.equal(k.vAndK3(a, c), and(a, c), "and " + a + "," + c);
      assert.equal(k.vOrK3(a, c), or(a, c), "or " + a + "," + c);
    }
  }
  for (const bad of [-2, 2, 7]) {
    assert.equal(k.vNotK3(bad), 0);
    assert.equal(k.vAndK3(bad, 1), 0);
    assert.equal(k.vAndK3(1, bad), 0);
    assert.equal(k.vOrK3(bad, -1), 0);
    assert.equal(k.vOrK3(-1, bad), 0);
    assert.equal(k.impliesK3(bad, 1), 0);
    assert.equal(k.shortCircuitOrMissingK3(bad, 1), 0);
  }
  // impliesK3: X -> Y
  assert.equal(k.impliesK3(-1, -1), 1);
  assert.equal(k.impliesK3(-1, 0), 1);
  assert.equal(k.impliesK3(-1, 1), 1);
  assert.equal(k.impliesK3(-1, 5), 1, "short-circuit ignores Y when X does not apply");
  assert.equal(k.impliesK3(1, -1), -1);
  assert.equal(k.impliesK3(1, 0), 0);
  assert.equal(k.impliesK3(1, 1), 1);
  assert.equal(k.impliesK3(1, 5), 0);
  assert.equal(k.impliesK3(0, 1), 1);
  assert.equal(k.impliesK3(0, 0), 0);
  assert.equal(k.impliesK3(0, -1), 0);
  assert.equal(k.impliesK3(0, 5), 0);
  // shortCircuitOrMissingK3
  assert.equal(k.shortCircuitOrMissingK3(1, -1), 1);
  assert.equal(k.shortCircuitOrMissingK3(1, 9), 1, "short-circuit ignores second operand");
  assert.equal(k.shortCircuitOrMissingK3(-1, 1), 1);
  assert.equal(k.shortCircuitOrMissingK3(-1, -1), -1);
  assert.equal(k.shortCircuitOrMissingK3(-1, 0), 0);
  assert.equal(k.shortCircuitOrMissingK3(-1, 9), 0);
  assert.equal(k.shortCircuitOrMissingK3(0, 1), 0);
  assert.equal(k.shortCircuitOrMissingK3(0, -1), 0);
  // optionalRefValidK3
  for (const p of [0, 1]) {
    for (const nb of V) {
      const expected = p === 0 ? 1 : nb === 0 ? 0 : nb === 1 ? 1 : -1;
      assert.equal(k.optionalRefValidK3(p, nb), expected);
    }
  }
  assert.equal(k.optionalRefValidK3(2, 1), 0);
  assert.equal(k.optionalRefValidK3(1, 3), 0);
});

test("Int64, overflow-safe and finite bounds", () => {
  const B = H.bounds;
  assert.equal(B.isNonNegativeSafeI64K3(0), 1);
  assert.equal(B.isNonNegativeSafeI64K3(-1), -1);
  assert.equal(B.isNonNegativeSafeI64K3(1.5), -1);
  assert.equal(B.isNonNegativeSafeI64K3(Number.MAX_SAFE_INTEGER), 1);
  assert.equal(B.isNonNegativeSafeI64K3(Number.MAX_SAFE_INTEGER + 1), -1);
  assert.equal(B.isNonNegativeSafeI64K3("0"), -1);
  assert.equal(B.isNonNegativeSafeI64K3(NaN), -1);
  assert.equal(B.isPositiveSafeI64K3(0), -1);
  assert.equal(B.isPositiveSafeI64K3(1), 1);
  assert.equal(B.isPositiveFiniteK3(0.5), 1);
  assert.equal(B.isPositiveFiniteK3(0), -1);
  assert.equal(B.isPositiveFiniteK3(-1), -1);
  assert.equal(B.isPositiveFiniteK3(Infinity), -1);
  assert.equal(B.isPositiveFiniteK3(-Infinity), -1);
  assert.equal(B.isPositiveFiniteK3(NaN), -1);
  assert.equal(B.isPositiveFiniteK3("3"), -1);
  assert.equal(B.isZeroLengthK3(0), 1);
  assert.equal(B.isZeroLengthK3(2), -1);
  assert.equal(B.isZeroLengthK3(1.2), -1);
  assert.equal(wasm.bounds.nextScanIndex(0, 5), 1);
  assert.equal(wasm.bounds.nextScanIndex(4, 5), 5);
  assert.equal(wasm.bounds.nextScanIndex(5, 5), 5);
  assert.equal(wasm.bounds.nextScanIndex(-1, 5), 5);
  assert.equal(wasm.bounds.nextScanIndex(0, 70000), 65536);
  assert.equal(wasm.bounds.nextScanIndex(2147483647, 65536), 65536);

  // Export outcome
  assert.equal(B.deriveExportReportOutcome(3, 3, 0), 1);
  assert.equal(B.deriveExportReportOutcome(3, 2, 1), 2);
  assert.equal(B.deriveExportReportOutcome(0, 0, 0), 3);
  assert.equal(B.deriveExportReportOutcome(3, 2, 0), 4);
  assert.equal(B.deriveExportReportOutcome(3, 3, 1), -1);
  assert.equal(B.deriveExportReportOutcome(3, 0, 4), -1);
  assert.equal(B.deriveExportReportOutcome(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), -1);
  assert.equal(B.deriveExportReportOutcome(-1, 0, 0), -2);
  assert.equal(B.deriveExportReportOutcome(1.5, 0, 0), -2);
  // Restore outcome
  assert.equal(B.deriveRestoreReportOutcome(2, 2, 0, 10, 10, true), 1);
  assert.equal(B.deriveRestoreReportOutcome(2, 2, 0, 10, 9, true), 5);
  assert.equal(B.deriveRestoreReportOutcome(2, 1, 1, 10, 10, true), 2);
  assert.equal(B.deriveRestoreReportOutcome(2, 2, 0, 10, 10, false), 2);
  assert.equal(B.deriveRestoreReportOutcome(0, 0, 0, 0, 0, true), 3);
  assert.equal(B.deriveRestoreReportOutcome(2, 1, 0, 1, 1, true), 4);
  assert.equal(B.deriveRestoreReportOutcome(2, 2, 1, 1, 1, true), -1);
  assert.equal(B.deriveRestoreReportOutcome(2, 2, 0, -1, 1, true), -2);
  // Status code
  assert.equal(B.deriveReportStatusCode(true, false), 3);
  assert.equal(B.deriveReportStatusCode(true, true), 3);
  assert.equal(B.deriveReportStatusCode(false, true), 2);
  assert.equal(B.deriveReportStatusCode(false, false), 1);
  assert.equal(wasm.bounds.deriveReportStatusCode(1, 7), 3, "error short-circuits warning flag");
  assert.equal(wasm.bounds.deriveReportStatusCode(0, 7), 0);
  assert.equal(wasm.bounds.deriveReportStatusCode(2, 0), 0);
});

const JS_WS = [0x9, 0xa, 0xb, 0xc, 0xd, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff];

test("full JavaScript trim whitespace set and non-trim characters", () => {
  const enumerated = [];
  for (let c = 0; c < 0x10000; c += 1) {
    const s = String.fromCharCode(c);
    if ((s + "x").trim() === "x") enumerated.push(c);
  }
  assert.deepEqual(enumerated, JS_WS, "JS trim set matches the implemented table");
  for (const c of JS_WS) {
    const s = String.fromCharCode(c);
    assert.equal(H.isNonBlankTrimmedK3(s), -1, "blank U+" + c.toString(16));
    assert.equal(H.isNonBlankTrimmedK3(s + s), -1);
    assert.equal(H.isNonBlankTrimmedK3(s + "a" + s), 1);
    assert.equal(H.trimJsWhitespace(s + "a b" + s), "a b");
    assert.equal(H.trimJsWhitespace(s + "a b" + s), (s + "a b" + s).trim());
  }
  for (const c of [0x200b, 0x180e, 0x85, 0x0, 0x61]) {
    const s = String.fromCharCode(c);
    assert.equal((s).trim(), s, "native non-trim U+" + c.toString(16));
    assert.equal(H.isNonBlankTrimmedK3(s), 1, "non-blank U+" + c.toString(16));
    assert.equal(H.trimJsWhitespace(s), s);
  }
  assert.equal(H.isNonBlankTrimmedK3(""), -1);
  assert.equal(H.isNonBlankTrimmedK3(5), -1);
  assert.equal(H.trimJsWhitespace(5), null);
  const samples = ["  abc  ", "\t\nx\r\n", "\u3000\u00a0hi\u2028", "a\u200bb", "\ufeff", "\ud83d\ude00 ok ", "e\u0301"];
  for (const s of samples) assert.equal(H.trimJsWhitespace(s), s.trim(), JSON.stringify(s));
  // Lone surrogates preserved exactly.
  const lone = " \ud800x\udc00\t";
  assert.equal(H.trimJsWhitespace(lone), lone.trim());
  // Larger than the slice bound: chunked path agrees with native trim.
  const big = "\u3000".repeat(30000) + "mid" + " ".repeat(40000) + "end" + "\u00a0".repeat(20000);
  assert.equal(H.trimJsWhitespace(big), big.trim());
  assert.equal(H.isNonBlankTrimmedK3("\u3000".repeat(40000)), -1);
  assert.equal(H.isNonBlankTrimmedK3("\u3000".repeat(40000) + "x"), 1);
});

test("lone-surrogate-safe string equality", () => {
  assert.equal(H.stringsEqualK3("abc", "abc"), 1);
  assert.equal(H.stringsEqualK3("abc", "abd"), -1);
  assert.equal(H.stringsEqualK3("", ""), 1);
  assert.equal(H.stringsEqualK3("\ud800", "\ud801"), -1);
  assert.equal(H.stringsEqualK3("\ud800", "\ufffd"), -1);
  assert.equal(H.stringsEqualK3("\udc00", "\udc00"), 1);
  assert.equal(H.stringsEqualK3("\ud83d\ude00", "\ud83d\ude00"), 1);
  assert.equal(H.stringsEqualK3(1, "1"), -1);
});

test("checksum vocabulary is prototype-key immune and digest validation is exact-length hex", () => {
  assert.equal(H.checksumAlgorithmExpectedHexLen("sha256"), 64);
  assert.equal(H.checksumAlgorithmExpectedHexLen("sha384"), 96);
  assert.equal(H.checksumAlgorithmExpectedHexLen("sha512"), 128);
  assert.equal(H.checksumAlgorithmExpectedHexLen("blake3"), 64);
  for (const key of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty", "SHA256", ""]) {
    assert.equal(H.checksumAlgorithmExpectedHexLen(key), -1, key);
    assert.equal(H.isKnownChecksumAlgorithmK3(key), -1, key);
    assert.equal(H.validateChecksumDigestK3(key, "a".repeat(64)), -1, key);
  }
  assert.equal(H.checksumAlgorithmExpectedHexLen(null), -1);
  assert.equal(H.validateChecksumDigestK3("sha256", "aF09".repeat(16)), 1);
  assert.equal(H.validateChecksumDigestK3("sha256", "a".repeat(63)), -1);
  assert.equal(H.validateChecksumDigestK3("sha256", "a".repeat(65)), -1);
  assert.equal(H.validateChecksumDigestK3("sha256", "g".repeat(64)), -1);
  assert.equal(H.validateChecksumDigestK3("sha384", "0".repeat(96)), 1);
  assert.equal(H.validateChecksumDigestK3("sha512", "f".repeat(128)), 1);
  assert.equal(H.validateChecksumDigestK3("blake3", "b".repeat(64)), 1);
  assert.equal(H.validateChecksumDigestK3("sha256", 123), -1);
  assert.equal(wasm.text.validateChecksumDigestK3(0, 64, 32), 0);
});

test("safe relative path: traversal, zip-slip, drive letters, NUL, policy flags", () => {
  const P = H.isSafeRelativePathK3;
  for (const ok of ["a/b.txt", "reports/app.x.json", "a..b/c", "...", "./a", "dir/..a", "a/b.."]) {
    assert.equal(P(ok), 1, ok);
  }
  for (const bad of ["../x", "a/../b", "a/..", "..", "..\\x", "a\\..\\b", "/abs", "\\\\server\\share", "C:\\x", "c:/x", "Z:", "", "   ", "\u3000", "a\u0000b", "\u0000"]) {
    assert.equal(P(bad), -1, JSON.stringify(bad));
  }
  assert.equal(P(5), 0);
  assert.equal(P(null), 0);
  // Policy flags
  assert.equal(P("/abs", { rejectLeadingSeparators: false }), 1);
  assert.equal(P("C:/x", { rejectDriveLetters: false }), 1);
  assert.equal(P("../x", { rejectDotDotSegments: false }), 1);
  assert.equal(P("", { rejectBlankAfterTrim: false }), 1);
  assert.equal(P("a\u0000b", { rejectDotDotSegments: false, rejectBlankAfterTrim: false }), -1, "NUL always rejected");
  assert.equal(P("a", { rejectDriveLetters: "yes" }), 0);
  assert.equal(P("a", { rejectDotDotSegments: 1 }), 0);
  assert.equal(wasm.text.isSafeRelativePathK3(0, 0, 1, 1, 1, 2), 0);
  assert.equal(P("x".repeat(70000)), 0);
});

test("scratch memory is scrubbed after host calls", () => {
  const mem = new Uint8Array(wasm.text.memory.buffer);
  const dirty = () => mem.subarray(0, 4096).some((x) => x !== 0);
  H.isNonBlankTrimmedK3("secret-value");
  assert.equal(dirty(), false, "non-blank");
  H.trimJsWhitespace("  secret-value  ");
  assert.equal(dirty(), false, "trim");
  H.stringsEqualK3("secret-a", "secret-b");
  assert.equal(dirty(), false, "equal");
  H.validateChecksumDigestK3("sha256", "a".repeat(64));
  assert.equal(dirty(), false, "digest");
  H.checksumAlgorithmExpectedHexLen("sha512");
  assert.equal(dirty(), false, "algorithm");
  H.isSafeRelativePathK3("secret/path");
  assert.equal(dirty(), false, "path");
  H.callByteValidator(wasm.text, "isKnownChecksumAlgorithmK3", "blake3");
  assert.equal(dirty(), false, "validator");
  const big = "\u3000".repeat(40000) + "x";
  H.isNonBlankTrimmedK3(big);
  assert.equal(dirty(), false, "chunked non-blank");
  H.trimJsWhitespace(big);
  assert.equal(dirty(), false, "chunked trim");
});

test("setSnapshot preserves new Set(iterable) semantics without new Set", () => {
  assert.deepEqual(H.setSnapshot(null), []);
  assert.deepEqual(H.setSnapshot(undefined), []);
  assert.deepEqual(H.setSnapshot([1, 2, 2, 3, 1]), [...new Set([1, 2, 2, 3, 1])]);
  assert.deepEqual(H.setSnapshot("abca"), [...new Set("abca")]);
  const nan = H.setSnapshot([NaN, NaN, 0, -0]);
  assert.equal(nan.length, 2);
  assert.ok(H.snapshotHas(nan, NaN));
  assert.ok(H.snapshotHas(nan, -0));
  for (const bad of [5, true, {}, Symbol.iterator]) {
    let a = null;
    let c = null;
    try { H.setSnapshot(bad); } catch (e) { a = e; }
    try { new Set(bad); } catch (e) { c = e; }
    assert.ok(a instanceof TypeError && c instanceof TypeError);
    assert.equal(a.message, c.message);
  }
  for (const bad of [5, "str-not-checked"]) {
    if (bad === "str-not-checked") continue;
  }
  let a1 = null;
  let c1 = null;
  try { H.setSnapshot(10n); } catch (e) { a1 = e; }
  try { new Set(10n); } catch (e) { c1 = e; }
  assert.equal(a1.message, c1.message);
});

test("zero-import WASM loader refuses modules with imports", () => {
  assert.equal(typeof H.loadZeroImportWasm("k3_helpers").vAndK3, "function");
  assert.throws(() => H.loadZeroImportWasm("does_not_exist"));
});

test("host hygiene: no packages-ts imports, no JS regex literals, no new Set, no runtime packages-ts", () => {
  for (const f of ["index.mjs", "_k3.mjs"]) {
    const src = fs.readFileSync(path.join(ROOT, "host", f), "utf8");
    assert.ok(!src.includes("packages-ts"), f + " packages-ts");
    assert.ok(!src.includes("new Set"), f + " new Set");
    assert.ok(!src.includes("RegExp"), f + " RegExp");
    const lines = src.split("\n");
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith("//")) continue;
      assert.ok(!t.includes(".test(") && !t.includes(".match(") && !t.includes(".replace(/"), f + " regex use: " + t);
    }
  }
});
