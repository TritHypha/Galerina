import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href);
const fungi = await import("../host/index.mjs");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-devtools-kb-graph/tests");
const LEGACY_TEST_FILES = ["kb-graph.test.mjs"];

test("devtools-kb-graph WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length, 4);

  const p = fungi.wasmModules.policy;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);
  assert.equal(p.conditionVerdictK3(-1), 0);

  assert.equal(p.kbGraphAdmissionK3(1, 1, 1), 1);
  assert.equal(p.kbGraphAdmissionK3(0, 1, 1), -1);
  assert.equal(p.kbGraphAdmissionK3(1, 0, 1), -1);
  assert.equal(p.kbGraphAdmissionK3(1, 1, 0), -1);
  assert.equal(p.kbGraphAdmissionK3(2, 1, 1), 0);
  assert.equal(p.kbGraphAdmissionK3(1, -1, 1), 0);

  assert.equal(p.classifyEdgeOutcome(1, 0, 0), 1);
  assert.equal(p.classifyEdgeOutcome(0, 1, 0), 2);
  assert.equal(p.classifyEdgeOutcome(0, 1, 1), 3);
  assert.equal(p.classifyEdgeOutcome(0, 0, 0), 0);
  assert.equal(p.classifyEdgeOutcome(2, 1, 0), -1);

  assert.equal(p.classifyOrphanOutcome(1, 0), 0);
  assert.equal(p.classifyOrphanOutcome(0, 0), 1);
  assert.equal(p.classifyOrphanOutcome(0, 1), 2);
  assert.equal(p.classifyOrphanOutcome(2, 0), -1);

  assert.equal(p.cliHasOutputsK3(0, 0, 0), -1);
  assert.equal(p.cliHasOutputsK3(1, 0, 0), 1);
  assert.equal(p.cliHasOutputsK3(2, 0, 0), 0);
});

test("differential parity: devtools-kb-graph export surface covers legacy runtime exports", async () => {
  for (const mod of ["graph.js", "reporter.js", "scanner.js"]) {
    const legacy = await import("../../../../../packages-ts/galerina-devtools-kb-graph/dist/" + mod);
    const missing = Object.keys(legacy).filter((k) => !(k in fungi));
    assert.deepEqual(missing, [], mod);
  }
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

test("host adapter hygiene: 0 packages-ts, 0 new Set/Map, 0 JS regexes", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
    assert.equal(/\bnew\s+(?:Set|Map)\b/.test(text), false, rel + " uses new Set/Map");
    assert.equal(/\bnew\s+RegExp\b/.test(text), false, rel + " uses new RegExp");
    for (const line of text.split(/\r?\n/)) {
      const code = line.replace(/\/\/.*$/, "");
      assert.equal(/\.replace\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/\.match(?:All)?\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/\.test\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/\.split\(\s*\//.test(code), false, rel + " uses regex literal: " + line);
      assert.equal(/=\s*\/[^/*]/.test(code), false, rel + " declares regex literal: " + line);
    }
  }
});

test("differential parity: legacy devtools-kb-graph test suite passes unchanged against the fungi host", () => {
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
      FUNGI_PARITY_PKG: "devtools-kb-graph",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
    },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
