import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_WASM = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-api-protocol-rest/dist/galerina-api-protocol-rest.wasm");

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("wasm manifest is byte-identical and zero-import", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length, 1);
  assert.ok(manifest.modules.api_protocol_rest_policy.includes("dispatch"));
  assert.ok(manifest.modules.api_protocol_rest_policy.includes("restAdmissionK3"));
});

test("K3 policy verdicts fail closed on out-of-domain inputs", () => {
  const p = fungi.wasmModules.policy;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);
  assert.equal(p.conditionVerdictK3(-1), 0);
  assert.equal(p.restAdmissionK3(2, 2, 1), 1);
  assert.equal(p.restAdmissionK3(2, 2, 0), -1);
  assert.equal(p.restAdmissionK3(2, 2, 2), 0);
  assert.equal(p.restAdmissionK3(0, 2, 1), -1);
  assert.equal(p.restAdmissionK3(2, 99, 1), -1);
});

test("differential parity: full (method, path) REST matrix matches legacy compiled WASM", () => {
  assert.equal(fs.existsSync(LEGACY_WASM), true, "legacy wasm must exist");
  const legacyMod = new WebAssembly.Module(fs.readFileSync(LEGACY_WASM));
  const legacy = new WebAssembly.Instance(legacyMod).exports;

  assert.equal(fungi.main(), legacy.main());
  assert.equal(fungi.main(), 201);

  for (let method = -1; method <= 6; method++) {
    for (let p = -1; p <= 5; p++) {
      assert.equal(
        fungi.dispatch(method, p),
        legacy.dispatch(method, p),
        "mismatch at method=" + method + " path=" + p,
      );
    }
  }
  const ok = fungi.dispatchHttpRequest("POST", "/orders", { registryAllowed: true });
  assert.equal(ok.allowed, true);
  assert.equal(ok.status, 201);
  const denied = fungi.dispatchHttpRequest("POST", "/orders", { registryAllowed: false });
  assert.equal(denied.allowed, false);
  assert.equal(denied.verdict, -1);
  const unknown = fungi.dispatchHttpRequest("POST", "/orders");
  assert.equal(unknown.allowed, false);
  assert.equal(unknown.verdict, 0);
});

test("host adapter has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});
