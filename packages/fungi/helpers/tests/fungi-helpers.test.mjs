// fungi-helpers.test.mjs -- verification suite for @galerina/fungi-helpers.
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
const MODULES = ["app_k3_helpers", "app_bounds_helpers", "app_text_helpers"];

const JS_WS = [0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff];

function packageFiles() {
  const out = [];
  for (const dir of ["src", "host", "tests", "wasm"]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) out.push(path.join(dir, f));
  }
  out.push("package.json", "README.md");
  return out;
}

test("manifest matches artifacts byte-for-byte and deterministic rebuild verifies", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "wasm", "build-manifest.json"), "utf8"));
  assert.equal(manifest.schema, "galerina.fungi-helpers.wasm-manifest.v1");
  assert.equal(manifest.compilerFlags.strictUnknownAsError, true);
  for (const [rel, info] of Object.entries(manifest.artifacts)) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.length, info.bytes, rel + " bytes");
    assert.equal(crypto.createHash("sha256").update(buf).digest("hex"), info.sha256, rel + " sha256");
  }
  await buildAll({ write: false });
});

test("every WASM module has zero imports", () => {
  for (const name of MODULES) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(ROOT, "wasm", name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name);
    const inst = new WebAssembly.Instance(mod);
    assert.ok(inst.exports.memory instanceof WebAssembly.Memory, name + " memory export");
  }
});

test("clean UTF-8: no BOM, no stray control bytes", () => {
  for (const rel of packageFiles()) {
    if (rel.endsWith(".wasm")) continue;
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.ok(!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf), rel + " BOM");
    for (const byte of buf) {
      const allowed = byte === 9 || byte === 10 || byte === 13;
      assert.ok(byte >= 32 || allowed, rel + " control byte " + byte);
      assert.notEqual(byte, 127, rel + " DEL");
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    assert.equal(Buffer.from(text, "utf8").length, buf.length, rel + " utf8 round trip");
  }
});

test("per-caller isolation: createFungiHelpers instances own distinct memories", () => {
  const a = H.createFungiHelpers();
  const b = H.createFungiHelpers();
  for (const key of ["k3", "bounds", "text"]) {
    assert.notEqual(a.memories[key], b.memories[key]);
    assert.notEqual(a.memories[key].buffer, b.memories[key].buffer);
    assert.notEqual(a.memories[key].buffer, H.defaultMemories[key].buffer);
  }
  assert.notEqual(a.memories.text.buffer, a.memories.k3.buffer);
  // Writing into one caller's memory is invisible to another caller.
  new Uint8Array(a.memories.text.buffer)[0] = 77;
  assert.equal(new Uint8Array(b.memories.text.buffer)[0], 0);
  assert.equal(a.text.isSlugK3("abc-def"), 1);
  assert.equal(b.text.isSlugK3("abc-def"), 1);
  assert.equal(new Uint8Array(b.memories.text.buffer)[0], 0);
  new Uint8Array(a.memories.text.buffer)[0] = 0;
});

test("scratch memory is zero after every call", () => {
  const h = H.createFungiHelpers();
  const samples = ["", "  abc  ", "\ud800", "a\u0000b", "../x", "1.2.3-rc.1+b", "\ufeff\u3000"];
  for (const s of samples) {
    h.text.trimJsWhitespace(s);
    assert.equal(h.scratchIsZero(), true, "trim " + JSON.stringify(s));
    h.text.equalsStagedK3(s, s + "x");
    assert.equal(h.scratchIsZero(), true);
    h.text.startsWithK3(s, s);
    h.text.endsWithK3(s, s);
    h.text.indexOfBounded(s + s, s);
    h.text.isAsciiIdentK3(s);
    h.text.isSlugK3(s);
    h.text.isHexK3(s);
    h.text.isHexK3(s, true);
    h.text.isDecimalDigitsK3(s);
    h.text.isSemverK3(s);
    h.text.isSafePathSegmentK3(s);
    h.text.isSafeSingleLineK3(s);
    h.text.isNonBlankTrimmedK3(s);
    assert.equal(h.scratchIsZero(), true, "text " + JSON.stringify(s));
  }
  h.k3.andK3(1, 0);
  h.bounds.checkedAddBounded(1n, 2n, 0n, 10n);
  assert.equal(h.scratchIsZero(), true);
  H.text.isSemverK3("1.0.0");
  assert.equal(H.defaultScratchIsZero(), true);
});

test("K3 combinators follow strict Kleene tables and fail closed", () => {
  const V = [-1, 0, 1];
  const k = H.k3;
  const and = (a, b) => Math.min(a, b);
  const or = (a, b) => Math.max(a, b);
  for (const a of V) {
    assert.equal(k.notK3(a), a === 0 ? 0 : -a);
    assert.equal(k.isValidK3(a), 1);
    for (const b of V) {
      assert.equal(k.andK3(a, b), and(a, b));
      assert.equal(k.all2K3(a, b), and(a, b));
      assert.equal(k.orK3(a, b), or(a, b));
      assert.equal(k.any2K3(a, b), or(a, b));
      assert.equal(k.impliesK3(a, b), or(a === 0 ? 0 : -a, b));
      for (const c of V) {
        assert.equal(k.all3K3(a, b, c), Math.min(a, b, c));
        assert.equal(k.any3K3(a, b, c), Math.max(a, b, c));
      }
    }
  }
  for (const bad of [-2147483648, -2, 2, 2147483647]) {
    assert.equal(k.isValidK3(bad), 0);
    assert.equal(k.notK3(bad), 0);
    assert.equal(k.andK3(bad, -1), 0);
    assert.equal(k.andK3(-1, bad), 0);
    assert.equal(k.orK3(bad, 1), 0);
    assert.equal(k.impliesK3(1, bad), 0);
    assert.equal(k.all3K3(1, 1, bad), 0);
    assert.equal(k.any3K3(-1, -1, bad), 0);
    assert.equal(k.requireAllowK3(bad), -1);
    assert.equal(k.coalesceUnknownK3(bad, 1), 0);
    assert.equal(k.coalesceUnknownK3(0, bad), 0);
  }
  assert.equal(k.boolToK3(1), 1);
  assert.equal(k.boolToK3(0), -1);
  assert.equal(k.boolToK3(2), 0);
  assert.equal(k.requireAllowK3(1), 1);
  assert.equal(k.requireAllowK3(0), 0);
  assert.equal(k.requireAllowK3(-1), -1);
  assert.equal(k.coalesceUnknownK3(0, -1), -1);
  assert.equal(k.coalesceUnknownK3(0, 1), 1);
  assert.equal(k.coalesceUnknownK3(1, -1), 1);
  assert.equal(k.coalesceUnknownK3(-1, 1), -1);
  assert.equal(k.andK3(1.5, 1), 0);
  assert.equal(k.andK3("1", 1), 0);
});

test("bounds helpers", () => {
  const b = H.bounds;
  assert.equal(b.clampInt(5, 0, 10), 5);
  assert.equal(b.clampInt(-5, 0, 10), 0);
  assert.equal(b.clampInt(50, 0, 10), 10);
  assert.equal(b.clampInt(5, 10, 0), 10);
  assert.equal(b.clampInt(2147483647, -2147483648, 2147483647), 2147483647);
  assert.equal(b.clampInt(1.5, 0, 2), null);
  assert.equal(b.inRangeIntK3(0, 0, 0), 1);
  assert.equal(b.inRangeIntK3(3, 0, 2), -1);
  assert.equal(b.inRangeIntK3(1, 2, 0), 0);
  assert.equal(b.inRangeInt64K3(9007199254740993n, 0n, 9223372036854775807n), 1);
  assert.equal(b.inRangeInt64K3(-9223372036854775808n, -9223372036854775808n, 0n), 1);
  assert.equal(b.inRangeInt64K3(5n, 6n, 1n), 0);
  assert.equal(b.inRangeInt64K3(1.5, 0, 2), 0);

  const MIN = -9223372036854775808n;
  const MAX = 9223372036854775807n;
  assert.equal(b.checkedAddBounded(MAX, 1n, MIN, MAX), null);
  assert.equal(b.checkedAddBounded(MIN, -1n, MIN, MAX), null);
  assert.equal(b.checkedAddBounded(MAX, 0n, MIN, MAX), MAX);
  assert.equal(b.checkedAddBounded(MIN, 0n, MIN, MAX), MIN);
  assert.equal(b.checkedAddBounded(2n, 3n, 0n, 5n), 5n);
  assert.equal(b.checkedAddBounded(2n, 4n, 0n, 5n), null);
  assert.equal(b.checkedAddBounded(2n, 3n, 6n, 5n), null);
  assert.equal(b.checkedAddBoundedK3(MAX, 1n, MIN, MAX), -1);
  assert.equal(b.checkedSubBounded(MIN, 1n, MIN, MAX), null);
  assert.equal(b.checkedSubBounded(MAX, -1n, MIN, MAX), null);
  assert.equal(b.checkedSubBounded(0n, MIN, MIN, MAX), null);
  assert.equal(b.checkedSubBounded(-1n, MIN, MIN, MAX), MAX);
  assert.equal(b.checkedSubBounded(5n, 7n, -2n, 0n), -2n);
  assert.equal(b.checkedSubBounded(5n, 8n, -2n, 0n), null);
  // Exhaustive small comparison against BigInt reference.
  for (let a = -20; a <= 20; a += 1) {
    for (let c = -20; c <= 20; c += 1) {
      const s = BigInt(a + c);
      const d = BigInt(a - c);
      assert.equal(b.checkedAddBounded(BigInt(a), BigInt(c), -10n, 10n), s >= -10n && s <= 10n ? s : null);
      assert.equal(b.checkedSubBounded(BigInt(a), BigInt(c), -10n, 10n), d >= -10n && d <= 10n ? d : null);
    }
  }

  assert.equal(b.validSliceRangeK3(0n, 0n, 0n), 1);
  assert.equal(b.validSliceRangeK3(2n, 3n, 5n), 1);
  assert.equal(b.validSliceRangeK3(2n, 4n, 5n), -1);
  assert.equal(b.validSliceRangeK3(6n, 0n, 5n), -1);
  assert.equal(b.validSliceRangeK3(-1n, 0n, 5n), 0);
  assert.equal(b.validSliceRangeK3(MAX, 1n, MAX), -1);
  assert.equal(b.validSliceRangeK3(0n, MAX, MAX), 1);

  assert.equal(b.windowEnd(0, 10, 25), 10);
  assert.equal(b.windowEnd(20, 10, 25), 25);
  assert.equal(b.windowEnd(25, 10, 25), 25);
  assert.equal(b.windowEnd(-1, 10, 25), 25);
  assert.equal(b.windowEnd(0, -1, 25), 25);
  assert.equal(b.nextWindowStart(0, 10, 25), 10);
  assert.equal(b.nextWindowStart(20, 10, 25), 25);
  assert.equal(b.nextWindowStart(0, 0, 25), 25);
  assert.equal(b.nextWindowStart(30, 10, 25), 25);

  assert.equal(b.percentToBpsK3(0), 0);
  assert.equal(b.percentToBpsK3(100), 10000);
  assert.equal(b.percentToBpsK3(37), 3700);
  assert.equal(b.percentToBpsK3(-1), -1);
  assert.equal(b.percentToBpsK3(101), -1);
});

test("whitespace classification covers exactly the 25 JS trim code points", () => {
  assert.equal(JS_WS.length, 25);
  for (let u = 0; u <= 0xffff; u += 1) {
    const expected = JS_WS.includes(u) ? 1 : 0;
    assert.equal(H.text.isJsWhitespaceUnit(u), expected, "unit " + u.toString(16));
  }
  for (const cp of JS_WS) {
    const ws = String.fromCharCode(cp);
    assert.equal(H.text.trimJsWhitespace(ws + "ab" + ws), "ab");
    assert.equal(("  " + ws + "ab" + ws + "\t").trim(), H.text.trimJsWhitespace("  " + ws + "ab" + ws + "\t"));
  }
  for (const cp of [0x200b, 0x180e, 0x85, 0x00]) {
    const s = String.fromCharCode(cp) + "x";
    assert.equal(H.text.trimJsWhitespace(s), s.trim());
  }
  const corpus = ["", "   ", "a", " x ", "\ud800 x \udc00", "\u3000\ufeff", "\u2028a\u2029"];
  for (const s of corpus) assert.equal(H.text.trimJsWhitespace(s), s.trim(), JSON.stringify(s));
  assert.equal(H.text.trimJsWhitespace(5), null);
  assert.equal(H.text.isNonBlankTrimmedK3(" \u3000 "), -1);
  assert.equal(H.text.isNonBlankTrimmedK3(" \u200bx "), 1);
});

test("lone-surrogate-safe equality, prefix, suffix, and bounded search", () => {
  const t = H.text;
  const pairs = [
    ["", ""], ["a", "a"], ["a", "b"], ["ab", "a"],
    ["\ud800", "\ud800"], ["\ud800", "\ufffd"], ["\udc00", "\ufffd"], ["\ud800", "\udc00"],
    ["\ud83d\ude00", "\ud83d\ude00"], ["a\ud800b", "a\ud800b"], ["\u0000", "\u0000"], ["\u0000", ""],
  ];
  for (const [a, b] of pairs) assert.equal(t.equalsStagedK3(a, b), a === b ? 1 : -1, JSON.stringify([a, b]));
  assert.equal(t.equalsStagedK3(1, "1"), 0);
  assert.equal(t.startsWithK3("\ud800abc", "\ud800"), 1);
  assert.equal(t.startsWithK3("\ufffdabc", "\ud800"), -1);
  assert.equal(t.startsWithK3("abc", ""), 1);
  assert.equal(t.startsWithK3("ab", "abc"), -1);
  assert.equal(t.endsWithK3("abc\udc00", "\udc00"), 1);
  assert.equal(t.endsWithK3("abc\ufffd", "\udc00"), -1);
  assert.equal(t.endsWithK3("abc", "bc"), 1);
  assert.equal(t.endsWithK3("abc", "abcd"), -1);
  assert.equal(t.indexOfBounded("hello world", "world"), 6);
  assert.equal(t.indexOfBounded("hello", "z"), -1);
  assert.equal(t.indexOfBounded("hello", ""), 0);
  assert.equal(t.indexOfBounded("", ""), 0);
  assert.equal(t.indexOfBounded("ab", "abc"), -1);
  assert.equal(t.indexOfBounded("\ud800\udc00x", "\udc00x"), 1);
  assert.equal(t.indexOfBounded("\ufffdx", "\udc00"), -1);
  assert.equal(t.indexOfBounded("aaaaab", "aab"), 3);
  assert.equal(t.indexOfBounded("abcdef", "f", 5), -2);
  assert.equal(t.indexOfBounded("abcdef", "f", 6), 5);
  assert.equal(t.indexOfBounded("abcdef", "a", 0), -2);
  assert.equal(t.indexOfBounded("abcdef", "a", -1), -3);
});

test("token validators", () => {
  const t = H.text;
  const cases = [
    ["isAsciiIdentK3", ["a", "_x9", "Z"], ["", "9a", "a-b", "a b", "\u00e9", "a\u0000"]],
    ["isSlugK3", ["a", "abc-def", "a1-b2", "0"], ["", "-a", "a-", "a--b", "Abc", "a_b", "a b"]],
    ["isDecimalDigitsK3", ["0", "123", "-1", "-007", "007"], ["", "-", "+1", "1.0", "1a", " 1", "--1"]],
    ["isSemverK3", ["0.0.0", "1.2.3", "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-0.3.7", "1.0.0-x.7.z.92", "1.0.0+20130313144700", "1.0.0-beta+exp.sha.5114f85", "1.0.0-rc.1+build.1"], ["", "1", "1.2", "01.2.3", "1.02.3", "1.2.03", "1.2.3-", "1.2.3+", "1.2.3-01", "1.2.3-a..b", "1.2.3-a_b", "v1.2.3", "1.2.3.4", "1.2.3+a..b"]],
    ["isSafePathSegmentK3", ["a", "..a", "a..", ".hidden", "a b", "\u00e9"], ["", ".", "..", "a/b", "a\\b", "c:d", "a\u0000b"]],
    ["isSafeSingleLineK3", ["", "hello world", "tab? no", "\u00e9"], ["a\nb", "a\rb", "a\tb", "a\u0000", "a\u007f", "a\u0085", "a\u2028", "a\u2029", "a\u000bb"]],
  ];
  for (const [name, good, bad] of cases) {
    for (const s of good) assert.equal(t[name](s), 1, name + " accepts " + JSON.stringify(s));
    for (const s of bad) assert.equal(t[name](s), -1, name + " rejects " + JSON.stringify(s));
    assert.equal(t[name](null), 0, name + " non-string");
  }
  for (const s of ["0", "deadbeef", "DEADBEEF", "DeAd"]) assert.equal(t.isHexK3(s), 1, "hex " + s);
  for (const s of ["", "xyz", "12g", "0x1"]) assert.equal(t.isHexK3(s), -1, "hex " + s);
  assert.equal(t.isHexK3("deadbeef", true), 1);
  assert.equal(t.isHexK3("DEADBEEF", true), -1);
  assert.equal(t.isHexK3("abc", "yes"), 0);
  // Every C0 control and DEL is rejected by single-line validation.
  for (let u = 0; u < 32; u += 1) assert.equal(t.isSafeSingleLineK3("a" + String.fromCharCode(u)), -1);
});

test("null-prototype insertion-ordered collections", () => {
  assert.deepEqual(H.orderedSetSnapshot(null), []);
  assert.deepEqual(H.orderedSetSnapshot([3, 1, 3, 2, 1]), [3, 1, 2]);
  assert.deepEqual(H.orderedSetSnapshot("abca"), ["a", "b", "c"]);
  const nan = H.orderedSetSnapshot([NaN, NaN, 0, -0]);
  assert.equal(nan.length, 2);
  assert.throws(() => H.orderedSetSnapshot(5), TypeError);

  const m = H.orderedMapSnapshot([["b", 1], ["a", 2], ["b", 3]]);
  assert.deepEqual(m, [["b", 3], ["a", 2]]);

  const s = H.createNullSet(["__proto__", "constructor"]);
  assert.equal(Object.getPrototypeOf(s), null);
  assert.equal(s.has("__proto__"), true);
  assert.equal(s.has("toString"), false);
  assert.equal(s.has("constructor"), true);
  s.add("toString").add("toString");
  assert.deepEqual(s.values(), ["__proto__", "constructor", "toString"]);
  assert.equal(s.size(), 3);
  assert.equal(s.delete("constructor"), true);
  assert.equal(s.delete("nope"), false);
  assert.deepEqual(s.values(), ["__proto__", "toString"]);

  const mm = H.createNullMap([["__proto__", 1]]);
  assert.equal(Object.getPrototypeOf(mm), null);
  assert.equal(mm.get("__proto__"), 1);
  assert.equal(mm.get("constructor"), undefined);
  assert.equal(mm.has("toString"), false);
  mm.set("constructor", 2).set("__proto__", 5);
  assert.deepEqual(mm.keys(), ["__proto__", "constructor"]);
  assert.deepEqual(mm.values(), [5, 2]);
  assert.deepEqual(mm.entries(), [["__proto__", 5], ["constructor", 2]]);
  mm.set(NaN, "nan");
  assert.equal(mm.get(NaN), "nan");
  assert.equal(mm.delete("__proto__"), true);
  assert.equal(mm.has("__proto__"), false);
  assert.equal({}.polluted, undefined);
});

test("loader refuses modules with imports and unknown names", async () => {
  const W = await import("../host/_wasm.mjs");
  assert.throws(() => W.compileZeroImportModule("does_not_exist"));
  assert.throws(() => W.compileZeroImportModule("../core/core-helpers/wasm/k3_helpers"));
});

test("hygiene: no core or legacy compiler references, no regex, no Set or Map constructors", () => {
  const legacyTree = "packages" + "-ts";
  const corePath = "packages/fungi/" + "core";
  const corePathWin = "packages\\fungi\\" + "core";
  for (const rel of packageFiles()) {
    if (rel.endsWith(".wasm")) continue;
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const importLines = src.split("\n").filter((line) => line.trim().startsWith("import") || line.includes(" from \".") || line.includes("import("));
    for (const line of importLines) {
      assert.ok(!line.includes(legacyTree), rel + " legacy compiler tree import: " + line);
      assert.ok(!line.includes(corePath) && !line.includes(corePathWin) && !line.includes("../core"), rel + " core import: " + line);
      assert.ok(!line.includes("core-helpers"), rel + " core-helpers import: " + line);
    }
    if (rel.startsWith("host")) {
      assert.ok(!src.includes("RegExp"), rel + " RegExp");
      assert.ok(!src.includes("new Set"), rel + " new Set");
      assert.ok(!src.includes("new Map"), rel + " new Map");
      assert.ok(!src.includes("process.env"), rel + " env access");
      const froms = src.split("from \"").slice(1).map((part) => part.slice(0, part.indexOf('"')));
      assert.ok(froms.length > 0, rel + " has imports");
      for (const spec of froms) {
        const ownLoaderRead = rel.endsWith("_wasm.mjs") && spec === "node:fs";
        assert.ok(spec.startsWith("./") || ownLoaderRead, rel + " non-relative import: " + spec);
      }
    }
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "@galerina/fungi-helpers");
  assert.equal(pkg.dependencies, undefined);
});
