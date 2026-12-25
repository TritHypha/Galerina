import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildHexDigest } from "../../wasm/hex-digest.mjs";
import { buildEnvLineClassifier } from "../../wasm/env-line-classifier.mjs";
import { buildMemoryFolderAllowlist } from "../../wasm/memory-folder-allowlist.mjs";

function loadZeroImportWasm(url) {
  const bytes = readFileSync(url);
  assert.equal(WebAssembly.validate(bytes), true);
  const mod = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  return { bytes, exports: new WebAssembly.Instance(mod).exports };
}

function writeUtf8(exports, offset, text) {
  const buf = Buffer.from(text, "utf8");
  new Uint8Array(exports.memory.buffer).set(buf, offset);
  return buf.length;
}

test("Pass 4 .wasm artifacts rebuild byte-identically with zero imports", async () => {
  const cases = [
    ["hex_digest.wasm", buildHexDigest],
    ["env_line_classifier.wasm", buildEnvLineClassifier],
    ["memory_folder_allowlist.wasm", buildMemoryFolderAllowlist],
  ];
  for (const [name, buildFn] of cases) {
    const built = await buildFn();
    const { bytes: pinned } = loadZeroImportWasm(new URL("../../wasm/" + name, import.meta.url));
    assert.deepEqual(Buffer.from(built), pinned, name + " must rebuild byte-identically");
  }
});

test("hex_digest.wasm enforces fail-closed hex validation and constant-time equality", () => {
  const { exports: w } = loadZeroImportWasm(new URL("../../wasm/hex_digest.wasm", import.meta.url));
  const goodA = "0123456789abcdef".repeat(4);
  const goodB = "0123456789abcdef".repeat(3) + "0123456789abcdee";
  const upper = "0123456789ABCDEF".repeat(4);
  const badChar = "0123456789abcdeg".repeat(4);

  const lA = writeUtf8(w, 0, goodA);
  const lB = writeUtf8(w, 128, goodB);
  const lU = writeUtf8(w, 256, upper);
  const lBad = writeUtf8(w, 384, badChar);

  assert.equal(w.isLowerSha256HexK3(0, lA), 1);
  assert.equal(w.isLowerSha256HexK3(0, 63), -1);
  assert.equal(w.isLowerSha256HexK3(0, 65), -1);
  assert.equal(w.isLowerSha256HexK3(256, lU), -1);
  assert.equal(w.isLowerSha256HexK3(384, lBad), -1);
  assert.equal(w.isLowerSha256HexK3(-1, 64), -1);

  assert.equal(w.isHexBytesK3(256, lU, 32), 1);
  assert.equal(w.isHexBytesK3(0, lA, 32), 1);
  assert.equal(w.isHexBytesK3(0, lA, 31), -1);
  assert.equal(w.isHexBytesK3(384, lBad, 32), -1);
  assert.equal(w.isHexBytesK3(0, 0, 0), -1);
  assert.equal(w.isHexBytesK3(0, 8194, 4097), -1);

  assert.equal(w.equalBytesK3(0, lA, 0, lA), 1);
  assert.equal(w.equalBytesK3(0, lA, 128, lB), -1);
  assert.equal(w.eqSha256HexK3(0, lA, 0, lA), 1);
  assert.equal(w.eqSha256HexK3(0, lA, 128, lB), -1);
  assert.equal(w.eqSha256HexK3(256, lU, 256, lU), -1); // uppercase is not valid lowercase sha256
});

test("env_line_classifier.wasm classifies raw .env lines and manifest names accurately", () => {
  const { exports: w } = loadZeroImportWasm(new URL("../../wasm/env_line_classifier.wasm", import.meta.url));

  for (const [name, expected] of [
    ["A", 1],
    ["DB_SECRET_1", 1],
    ["A".repeat(64), 1],
    ["A".repeat(65), -1],
    ["", -1],
    ["a_KEY", -1],
    ["1KEY", -1],
    ["_KEY", -1],
    ["KEY-1", -1],
  ]) {
    const n = writeUtf8(w, 0, name);
    assert.equal(w.isValidManifestNameK3(0, n), expected, "manifest name: " + name);
  }

  for (const [line, cls, eqIdx] of [
    ["", 0, -1],
    ["\r", 0, -1],
    ["# comment", 1, -1],
    ["# comment\r", 1, -1],
    ["KEY=abcd", 2, 3],
    ["KEY=\r", 2, 3],
    ["_a9=x=y\r", 2, 3],
    [" KEY=abcd", -1, -1],
    ["1KEY=abcd", -1, -1],
    ["KEY-1=abcd", -1, -1],
    ["KEY_ONLY", -1, -1],
    ["=value", -1, -1],
  ]) {
    const n = writeUtf8(w, 0, line);
    assert.equal(w.classifyEnvLine(0, n), cls, "line class: " + JSON.stringify(line));
    assert.equal(w.envLineEqIndex(0, n), eqIdx, "line eqIdx: " + JSON.stringify(line));
  }
});

test("memory_folder_allowlist.wasm enforces byte-path allowlist, refused basenames, and dot-dot checks", () => {
  const { exports: w } = loadZeroImportWasm(new URL("../../wasm/memory_folder_allowlist.wasm", import.meta.url));

  for (const [p, expected] of [
    ["packages/fungi/memory", -1],
    ["../escape", 1],
    ["a/b/../c", 1],
    ["a..b", 1],
    ["", -1],
  ]) {
    const n = writeUtf8(w, 0, p);
    assert.equal(w.hasDotDotK3(0, n), expected, "dotDot: " + p);
  }
  assert.equal(w.hasDotDotK3(-1, 2), 0);

  const FILES_BASE = 4096;
  const PREFIXES_BASE = 16384;
  const REFUSED_BASE = 32768;
  const filesLen = writeUtf8(w, FILES_BASE, ["README.md", "src/kernel.fungi"].join("\n"));
  const prefixesLen = writeUtf8(w, PREFIXES_BASE, ["host/", "tests/31-body-reader/"].join("\n"));
  const refusedLen = writeUtf8(w, REFUSED_BASE, ["package.json", "package.fungi.json", "node_modules"].join("\n"));

  const checkRel = (rel) => {
    const n = writeUtf8(w, 0, rel);
    return w.matchAllowedRelInTablesK3(0, n, FILES_BASE, filesLen, PREFIXES_BASE, prefixesLen);
  };
  assert.equal(checkRel("README.md"), 1);
  assert.equal(checkRel("src"), 1); // ancestor of src/kernel.fungi
  assert.equal(checkRel("src/kernel.fungi"), 1);
  assert.equal(checkRel("host"), 1); // stem of host/
  assert.equal(checkRel("host/owner.mjs"), 1); // under host/
  assert.equal(checkRel("tests"), 1); // ancestor of tests/31-body-reader/
  assert.equal(checkRel("tests/31-body-reader/folder-guard.test.mjs"), 1);
  assert.equal(checkRel("host_evil/x.mjs"), -1);
  assert.equal(checkRel("src/unlisted.fungi"), -1);
  assert.equal(checkRel("README.md.bak"), -1);

  const checkRefused = (name) => {
    const n = writeUtf8(w, 0, name);
    return w.matchExactInTableK3(0, n, REFUSED_BASE, refusedLen);
  };
  assert.equal(checkRefused("package.json"), 1);
  assert.equal(checkRefused("node_modules"), 1);
  assert.equal(checkRefused("package.json.bak"), -1);
  assert.equal(checkRefused("README.md"), -1);
});
