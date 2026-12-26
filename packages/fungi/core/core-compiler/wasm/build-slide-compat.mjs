// build-admission.mjs - Deterministic SLIDE compatibility policy builder.
// Uses the same compiler pipeline and flags as build-wasm.mjs and a separate manifest.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MANIFEST_PATH = path.join(HERE, "slide-compat-manifest.json");
const NAME = "compiler_slide_compat_policy";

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
  const raw = fs.readFileSync(srcPath);
  return compileSource(name, raw);
}

export async function compileSource(name, input) {
  const raw = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  const src = raw.toString("utf8");
  if (!Buffer.from(src, "utf8").equals(raw) || src.includes("\r") || src.charCodeAt(0) === 0xfeff) {
    throw new Error(name + ": source must be UTF-8 without BOM and with LF line endings");
  }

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
  if (!asm.valid || !asm.wasm || !Array.isArray(asm.diagnostics) || asm.diagnostics.length !== 0) {
    throw new Error(name + " assemble failed: " + (asm.error ?? "assembly diagnostics or missing binary"));
  }

  const wasm = Buffer.from(asm.wasm);
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm has non-empty imports");
  }
  const inst = new WebAssembly.Instance(mod);
  const exports = Object.keys(inst.exports).filter((k) => typeof inst.exports[k] === "function");

  return { name, src, wat: Buffer.from(wat, "utf8"), wasm, exports };
}

export async function buildSlideCompat({ write = false } = {}) {
  const res = await compileModule(NAME);
  const artifacts = {};
  const entries = [
    ["src/" + NAME + ".fungi", Buffer.from(res.src, "utf8")],
    ["wasm/" + NAME + ".wat", res.wat],
    ["wasm/" + NAME + ".wasm", res.wasm],
  ];
  for (const [rel, bytes] of entries) {
    const abs = path.join(ROOT, rel);
    if (write) {
      fs.writeFileSync(abs, bytes);
    } else if (!fs.readFileSync(abs).equals(bytes)) {
      throw new Error(rel + " differs");
    }
    artifacts[rel] = { bytes: bytes.length, sha256: sha256(bytes) };
  }
  const manifest = {
    schema: "galerina.core-compiler.slide-compat-manifest.v1",
    compilerFlags: {
      requireVersionHeader: true,
      strictUnknownAsError: true,
      effectsMode: "production",
      target: "wasm-standalone",
    },
    modules: { [NAME]: res.exports },
    imports: 0,
    artifacts,
  };
  const manifestJson = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
  if (write) {
    fs.writeFileSync(MANIFEST_PATH, manifestJson);
  } else if (!fs.readFileSync(MANIFEST_PATH).equals(manifestJson)) {
    throw new Error("slide-compat-manifest.json differs");
  }
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write");
  const manifest = await buildSlideCompat({ write });
  const wasm = manifest.artifacts["wasm/" + NAME + ".wasm"];
  console.log((write ? "Wrote" : "Verified") + " " + NAME + ".wasm: " + wasm.bytes + " B, imports=0, sha256=" + wasm.sha256);
}
