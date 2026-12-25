import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { parseHexSliceWasm, binarySearchRangesWasm } from "../host/_k3.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-tri-regex/tests");
const LEGACY_TEST_FILES = [
  "differential.test.mjs",
  "redos.test.mjs",
  "refusals.test.mjs",
  "semantics.test.mjs",
  "streaming.test.mjs",
  "tables.test.mjs",
  "version-drift.test.mjs",
];

test("tri-regex WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length, 3);

  const { policy, lexer, engine } = fungi.wasmModules;

  // Policy K3 checks
  assert.equal(policy.conditionVerdictK3(1), 1);
  assert.equal(policy.conditionVerdictK3(0), -1);
  assert.equal(policy.conditionVerdictK3(2), 0);
  assert.equal(policy.conditionVerdictK3(-1), 0);
  assert.equal(policy.triRegexBudgetAdmissionK3(10, 100, 5, 50), 1);
  assert.equal(policy.triRegexBudgetAdmissionK3(101, 100, 5, 50), -1);
  assert.equal(policy.triRegexBudgetAdmissionK3(10, 100, 51, 50), -1);
  assert.equal(policy.triRegexBudgetAdmissionK3(-1, 100, 5, 50), 0);
  assert.equal(policy.triRegexBudgetAdmissionK3(10, 0, 5, 50), 0);
  assert.equal(policy.validateBudgetFieldK3(1, 4096n, 1n), 1);
  assert.equal(policy.validateBudgetFieldK3(1, 0n, 1n), -1);
  assert.equal(policy.validateBudgetFieldK3(0, 10n, 1n), -1);
  assert.equal(policy.validateBudgetFieldK3(2, 10n, 1n), 0);
  assert.equal(policy.validateMaxNestingCeilingK3(32n, 32n), 1);
  assert.equal(policy.validateMaxNestingCeilingK3(33n, 32n), -1);
  assert.equal(policy.isRepetitionOrderValidK3(3n, 1, 5n), 1);
  assert.equal(policy.isRepetitionOrderValidK3(5n, 1, 3n), -1);
  assert.equal(policy.isRepetitionOrderValidK3(5n, 0, 0n), 1);

  // Lexer K3 & linear-memory hex parsing checks
  assert.equal(lexer.isAsciiDigitK3(0x30), 1);
  assert.equal(lexer.isAsciiDigitK3(0x41), -1);
  assert.equal(lexer.isAsciiDigitK3(-1), 0);
  assert.equal(lexer.classifyEscapeKind(0x64), 1);
  assert.equal(lexer.classifyEscapeKind(0x62), 20);
  assert.equal(lexer.classifyEscapeKind(0x31), 22);
  assert.equal(lexer.classifyGroupQuestionKind(0x3a, -1), 1);
  assert.equal(lexer.classifyGroupQuestionKind(0x3c, 0x3d), 4);
  assert.equal(parseHexSliceWasm("1f600", 1, 6), 0x1f600);
  assert.equal(parseHexSliceWasm("41", 2, 2), 0x41);
  assert.equal(parseHexSliceWasm("zz", 2, 2), -1);
  assert.equal(parseHexSliceWasm("1234567", 1, 6), -1);

  // Engine certificate math, linear-memory range search, and streaming K3 checks
  assert.equal(engine.computeWords(0n), 1n);
  assert.equal(engine.computeWords(32n), 1n);
  assert.equal(engine.computeWords(33n), 2n);
  assert.equal(engine.rangeSearchComparisons(0), 0);
  assert.equal(engine.rangeSearchComparisons(1), 1);
  assert.equal(engine.rangeSearchComparisons(4), 3);
  assert.deepEqual(binarySearchRangesWasm(0x42, [[0x30, 0x39], [0x41, 0x5a], [0x61, 0x7a]]), { matched: true, comparisons: 1 });
  assert.deepEqual(binarySearchRangesWasm(0x5f, [[0x30, 0x39], [0x41, 0x5a], [0x61, 0x7a]]), { matched: false, comparisons: 2 });
  assert.equal(engine.streamFeedVerdictK3(1, 0), 1);
  assert.equal(engine.streamFeedVerdictK3(0, 0), 0);
  assert.equal(engine.streamFeedVerdictK3(0, 1), -1);
  assert.equal(engine.streamEndCollapseVerdictK3(1), 1);
  assert.equal(engine.streamEndCollapseVerdictK3(0), -1);
  assert.equal(engine.streamEndCollapseVerdictK3(2), 0);
});

test("differential parity: tri-regex export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../packages-ts/galerina-tri-regex/dist/index.js");
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
});

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("host adapter hygiene: 0 packages-ts references, 0 JS regexes, 0 new Set / new Map", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
    assert.equal(/\bnew\s+(Set|Map|RegExp)\b/.test(text), false, rel + " uses new Set/Map/RegExp");
    // Ensure no JS regex literal (e.g., /.../flags) appears in code lines
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
      assert.equal(/\.test\s*\(/.test(trimmed) && trimmed.includes("/"), false, rel + " has JS regex literal: " + trimmed);
    }
  }
});

test("differential parity: legacy tri-regex test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    cwd: path.resolve(LEGACY_TESTS, ".."),
    env: {
      ...env,
      FUNGI_PARITY_PKG: "tri-regex",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
    },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  assert.equal(run.status, 0, "legacy suite failed against fungi host:\n" + out);
  assert.match(out, /# fail 0/);
});
