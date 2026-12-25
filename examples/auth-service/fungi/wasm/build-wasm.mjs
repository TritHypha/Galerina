import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MANIFEST_PATH = path.join(HERE, "build-manifest.json");

const MODULES = [
  "deno_adapter_policy",
];

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function assertClean(label, diagnostics) {
  const bad = (diagnostics ?? []).filter((d) => d.severity === "error" || d.severity === "warning");
  if (bad.length > 0) {
    throw new Error(label + ": " + JSON.stringify(bad, (_, v) => typeof v === "bigint" ? v.toString() : v));
  }
}

export async function compileModule(name) {
  const srcPath = path.join(ROOT, "src", name + ".fungi");
  const src = fs.readFileSync(srcPath, "utf8").replaceAll("\r\n", "\n");

  const parsed = L.parseProgram(src, name + ".fungi", { requireVersionHeader: true });
  assertClean(name + " parse", parsed.diagnostics);

  const tc = L.checkTypes(parsed.ast);
  assertClean(name + " types", tc.diagnostics);

  const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  if ((ovf.diagnostics ?? []).length > 0) {
    throw new Error(name + " overflow: " + JSON.stringify(ovf.diagnostics, (_, v) => typeof v === "bigint" ? v.toString() : v));
  }

  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of fx) {
    assertClean(name + " effects", row.diagnostics);
    if (row.qualifier !== "pure" || (row.observedEffects ?? []).length !== 0) {
      throw new Error(name + " non-pure flow: " + JSON.stringify(row));
    }
  }

  const gov = L.verifyGovernance(parsed.ast, parsed.flows, fx, "production", name + ".fungi");
  assertClean(name + " governance", gov.diagnostics);

  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  if (!asm.valid || !asm.wasm) {
    throw new Error(name + " assemble failed: " + (asm.error ?? "unknown"));
  }

  const wasm = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(wasm);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(name + " must have 0 WASM imports, found " + imports.length);
  }
  const exports = WebAssembly.Module.exports(mod).map((e) => e.name).sort();

  const watPath = path.join(HERE, name + ".wat");
  const wasmPath = path.join(HERE, name + ".wasm");
  fs.writeFileSync(watPath, wat, "utf8");
  fs.writeFileSync(wasmPath, wasm);

  return {
    name,
    source: "src/" + name + ".fungi",
    sourceSha256: sha256(Buffer.from(src, "utf8")),
    wat: "wasm/" + name + ".wat",
    watSha256: sha256(Buffer.from(wat, "utf8")),
    wasm: "wasm/" + name + ".wasm",
    wasmBytes: wasm.length,
    wasmSha256: sha256(wasm),
    imports: imports.length,
    exports,
  };
}

export async function buildAll() {
  const entries = [];
  for (const name of MODULES) {
    entries.push(await compileModule(name));
  }
  const manifest = {
    schemaVersion: 1,
    package: "examples/auth-service/fungi",
    zeroImportWasm: true,
    modules: entries,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = await buildAll();
  console.log("Built " + manifest.modules.length + " WASM module(s) for " + manifest.package);
}
