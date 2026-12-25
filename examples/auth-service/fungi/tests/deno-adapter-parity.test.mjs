import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const HOST_DIR = path.join(PKG_ROOT, "host");
const LEGACY_ADAPTER = path.resolve(PKG_ROOT, "..", "deno-adapter.ts");

function listFilesRec(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

function loadLegacyHandler() {
  const src = fs.readFileSync(LEGACY_ADAPTER, "utf8");
  const stripped = src.replace(/\(req:\s*Request\)/g, "(req)");
  let captured = null;
  const fakeDeno = {
    serve(handler) {
      captured = handler;
    },
  };
  const fn = new Function("Deno", "URL", "Response", stripped);
  fn(fakeDeno, URL, Response);
  assert.equal(typeof captured, "function", "expected legacy Deno.serve handler");
  return captured;
}

test("deno_adapter_policy.wasm has 0 imports and matches build-manifest.json", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(PKG_ROOT, "wasm", "build-manifest.json"), "utf8"),
  );
  assert.equal(manifest.zeroImportWasm, true);
  assert.equal(manifest.modules.length, 1);
  const entry = manifest.modules[0];
  const bytes = fs.readFileSync(path.join(PKG_ROOT, entry.wasm));
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha, entry.wasmSha256);
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
});

test("pure K3 WASM routing, status code, and governance policies", () => {
  const p = fungi.loadDenoAdapterPolicy();
  assert.equal(p.denoAdapterRouteK3(1, 1), 1);
  assert.equal(p.denoAdapterRouteK3(1, 2), 1);
  assert.equal(p.denoAdapterRouteK3(2, 2), 0);
  assert.equal(p.denoAdapterRouteK3(2, 1), -1);
  assert.equal(p.denoAdapterRouteK3(0, 1), -1);
  assert.equal(p.denoAdapterRouteK3(-1, 1), -1);
  assert.equal(p.denoAdapterRouteK3(3, 1), -1);

  assert.equal(p.denoAdapterStatusCode(1, 1), 200);
  assert.equal(p.denoAdapterStatusCode(2, 2), 503);
  assert.equal(p.denoAdapterStatusCode(2, 1), 404);
  assert.equal(p.denoAdapterStatusCode(0, 0), 404);

  assert.equal(p.denoAdapterGovernanceK3(1, 1, 1), 1);
  assert.equal(p.denoAdapterGovernanceK3(0, 1, 1), -1);
  assert.equal(p.denoAdapterGovernanceK3(1, 0, 1), -1);
  assert.equal(p.denoAdapterGovernanceK3(1, 1, 0), -1);
  assert.equal(p.denoAdapterGovernanceK3(2, 1, 1), 0);

  assert.equal(
    fungi.evaluateAdapterGovernance({
      hasFungiSource: true,
      phase: 43,
      zeroTsImports: true,
    }).status,
    "ADMITTED",
  );
  assert.equal(fungi.evaluateAdapterGovernance({}).status, "UNKNOWN");
});

test("differential HTTP parity against examples/auth-service/deno-adapter.ts", async () => {
  const legacyHandler = loadLegacyHandler();
  const cases = [
    new Request("https://auth.galerina.local/health", { method: "GET" }),
    new Request("https://auth.galerina.local/health", { method: "POST" }),
    new Request("https://auth.galerina.local/auth/verify", { method: "POST" }),
    new Request("https://auth.galerina.local/auth/verify", { method: "GET" }),
    new Request("https://auth.galerina.local/not-found", { method: "GET" }),
  ];

  for (const req of cases) {
    const legacyRes = await legacyHandler(req);
    const fungiRes = await fungi.handleAuthServiceRequest(req);
    assert.equal(fungiRes.status, legacyRes.status, "status mismatch for " + req.method + " " + req.url);
    assert.equal(
      fungiRes.headers.get("content-type"),
      legacyRes.headers.get("content-type"),
      "content-type mismatch",
    );
    assert.equal(
      fungiRes.headers.get("x-galerina-phase"),
      legacyRes.headers.get("x-galerina-phase"),
      "x-galerina-phase mismatch",
    );
    assert.deepEqual(await fungiRes.json(), await legacyRes.json(), "body mismatch");
  }

  let wired = false;
  fungi.startDenoAdapter((fn) => {
    wired = fn === fungi.handleAuthServiceRequest;
    return { started: true };
  });
  assert.equal(wired, true);
});

test("host adapter has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});
