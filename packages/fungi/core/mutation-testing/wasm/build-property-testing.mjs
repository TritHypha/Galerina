// build-property-testing.mjs — RD-3981 deterministic builder for property_testing.wasm.
// Same compiler pipeline and flags as build-wasm.mjs; writes/verifies a separate manifest
// so the existing mutation-testing build-manifest.json stays byte-identical.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MANIFEST_PATH = path.join(HERE, "property-testing-manifest.json");

const MODULES = [
  "property_testing",
];

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function assertClean(label, diagnostics) {
  const bad = (diagnostics ?? []).filter((d) => d.severity === "error" || d.severity === "warning");
  if (bad.length > 0) {
    throw new Error(`${label}: ${JSON.stringify(bad, (_, v) => typeof v === "bigint" ? v.toString() : v)}`);
  }
}

export async function compileModule(name) {
  const srcPath = path.join(ROOT, "src", `${name.replaceAll("_", "-")}.fungi`);
  const src = fs.readFileSync(srcPath, "utf8").replaceAll("\r\n", "\n");

  const parsed = L.parseProgram(src, `${name}.fungi`, { requireVersionHeader: true });
  assertClean(`${name} parse`, parsed.diagnostics);

  const tc = L.checkTypes(parsed.ast);
  assertClean(`${name} types`, tc.diagnostics);

  const ovf = L.checkI32OverflowRanges(parsed.ast, { strictUnknownAsError: true });
  if ((ovf.diagnostics ?? []).length > 0) {
    throw new Error(`${name} overflow: ${JSON.stringify(ovf.diagnostics, (_, v) => typeof v === "bigint" ? v.toString() : v)}`);
  }

  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  for (const row of fx) {
    assertClean(`${name} effects`, row.diagnostics);
    if (row.qualifier !== "pure" || (row.observedEffects ?? []).length !== 0) {
      throw new Error(`${name} non-pure flow: ${JSON.stringify(row)}`);
    }
  }

  const gov = L.verifyGovernance(parsed.ast, parsed.flows, fx, "production", `${name}.fungi`);
  assertClean(`${name} governance`, gov.diagnostics);

  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  if (!asm.valid || (asm.diagnostics ?? []).length > 0) {
    throw new Error(`${name} WAT assembly failed: ${JSON.stringify(asm.diagnostics)}`);
  }

  const wasmBytes = Buffer.from(asm.wasm);
  const wasmMod = new WebAssembly.Module(wasmBytes);
  const importCount = WebAssembly.Module.imports(wasmMod).length;
  if (importCount !== 0) {
    throw new Error(`${name}.wasm has ${importCount} imports (must be 0)`);
  }
  const exportsList = WebAssembly.Module.exports(wasmMod)
    .filter((e) => e.kind === "function")
    .map((e) => e.name)
    .sort();

  return {
    name,
    srcBytes: Buffer.from(src, "utf8"),
    watBytes: Buffer.from(wat.replaceAll("\r\n", "\n"), "utf8"),
    wasmBytes,
    importCount,
    exportsList,
  };
}

async function main() {
  const writeMode = process.argv.includes("--write");
  const manifest = {
    package: "@galerina/mutation-testing",
    compilerFlags: {
      requireVersionHeader: true,
      strictUnknownAsError: true,
      effectsMode: "production",
      target: "wasm-standalone",
    },
    modules: {},
  };

  for (const name of MODULES) {
    const built = await compileModule(name);
    const watPath = path.join(HERE, `${name}.wat`);
    const wasmPath = path.join(HERE, `${name}.wasm`);

    if (writeMode) {
      fs.writeFileSync(watPath, built.watBytes);
      fs.writeFileSync(wasmPath, built.wasmBytes);
    } else {
      const existingWasm = fs.readFileSync(wasmPath);
      const existingWat = fs.readFileSync(watPath);
      if (!existingWasm.equals(built.wasmBytes)) {
        throw new Error(`${name}.wasm is NOT byte-identical to rebuilt output`);
      }
      if (!existingWat.equals(built.watBytes)) {
        throw new Error(`${name}.wat is NOT byte-identical to rebuilt output`);
      }
    }

    manifest.modules[name] = {
      source: `src/${name.replaceAll("_", "-")}.fungi`,
      sourceSha256: sha256(built.srcBytes),
      wat: `wasm/${name}.wat`,
      watSha256: sha256(built.watBytes),
      wasm: `wasm/${name}.wasm`,
      wasmSha256: sha256(built.wasmBytes),
      wasmBytes: built.wasmBytes.length,
      importCount: built.importCount,
      exports: built.exportsList,
    };
  }

  const manifestJson = JSON.stringify(manifest, null, 2) + "\n";
  if (writeMode) {
    fs.writeFileSync(MANIFEST_PATH, manifestJson, "utf8");
    console.log("WROTE", MODULES.length, "zero-import WASM modules to", HERE);
  } else {
    const existingManifest = fs.readFileSync(MANIFEST_PATH, "utf8").replaceAll("\r\n", "\n");
    if (existingManifest !== manifestJson) {
      throw new Error("build-manifest.json is NOT byte-identical to rebuilt manifest");
    }
    console.log("VERIFIED", MODULES.length, "zero-import WASM modules byte-identically (0 total imports)");
  }

  for (const name of MODULES) {
    const m = manifest.modules[name];
    console.log(`  ${name}.wasm: ${m.wasmBytes} B, imports=${m.importCount}, sha256=${m.wasmSha256.slice(0, 16)}..., exports=${m.exports.length}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}