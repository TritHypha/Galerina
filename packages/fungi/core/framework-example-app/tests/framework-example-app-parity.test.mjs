import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register as registerArchiveBridge } from "node:module";
registerArchiveBridge(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/lib/archive-bridge-loader.mjs")).href);

import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-framework-example-app/tests");
const LEGACY_TEST_FILES = ["example-app-hold-pin.test.mjs","proofs.test.mjs","route-capability-grants.test.mjs"];

test("framework-example-app WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.exampleAppBootAdmissionK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.exampleAppBootAdmissionK3(0, 1, 1), -1);
  assert.equal(fungi.wasmModules.policy.exampleAppBootAdmissionK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.exampleAppBootAdmissionK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.exampleAppBootAdmissionK3(2, 1, 1), 0);

});

test("differential parity: framework-example-app export surface covers legacy server exports", async () => {
  const legacy = await import("../../../../../archive-ts-packages/galerina-framework-example-app/dist/server.js");
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
});

test("differential parity: parseConfig and loadConfig match legacy output", async () => {
  const legacy = await import("../../../../../archive-ts-packages/galerina-framework-example-app/dist/config.js");
  const fungiCfg = fungi.loadConfig(fungi.paths.configPath);
  const legacyCfg = legacy.loadConfig(fungi.paths.configPath);
  assert.deepEqual(fungiCfg, legacyCfg);
});

test("differential HTTP parity: createGreetingKernel over ephemeral port:0 api-server closes cleanly", async () => {
  const apiServer = await import("../../framework-api-server/host/index.mjs");
  const cfg = fungi.loadConfig(fungi.paths.configPath);
  const stubGreeting = { invoke: () => 200 };
  const kernel = fungi.createGreetingKernel(cfg, stubGreeting);
  const srv = apiServer.createApiServer({ kernel, allowInsecureLoopback: true });
  const bound = await apiServer.listen(srv, { host: "127.0.0.1", port: 0 });
  try {
    const res = await fetch((`http://127.0.0.1:${bound.port}`) + cfg.greeting.route, { headers: { connection: "close" } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.message, cfg.greeting.message);
    assert.equal(typeof body, "object");

    const miss = await fetch((`http://127.0.0.1:${bound.port}`) + "/nonexistent", { headers: { connection: "close" } });
    assert.equal(miss.status, 404);
    await miss.text();
  } finally {
    await new Promise((resolve) => srv.close(resolve));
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

test("host adapter has 0 imports from packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, rel + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});

test("differential parity: legacy framework-example-app test suite passes unchanged against the fungi host", () => {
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
      FUNGI_PARITY_PKG: "framework-example-app",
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
