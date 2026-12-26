import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MANIFEST_PATH = path.join(HERE, "build-manifest.json");

const MODULES = [
  "compiler_pipeline_policy",
  "compiler_diagnostics_policy",
  "compiler_fixpoint_policy",
  "compiler_lexer_vocab",
  "compiler_lexer_scan",
  "compiler_k3_verdict",
  "compiler_effect_policy",
  "compiler_governance_policy",
  "compiler_parser_policy",
  "compiler_syntax_safety",
  "compiler_i32_range",
  "compiler_type_policy",
  "compiler_value_state",
  "compiler_gir_policy",
  "compiler_gir_lowering",
  "compiler_wat_policy",
  "compiler_wasm_encode",
  "compiler_runtime_policy",
  "compiler_interpreter_ops",
  "compiler_driver_policy",
  "compiler_self_hosted_fixpoint",
  "compiler_gir_v2_policy",
  "compiler_v2_lowering_policy",
  "compiler_v2_memory_link_policy",
  "compiler_v2_pq_thermal_policy",
  "compiler_v2_aot_policy",
  "compiler_termination_branch_policy",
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
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm has non-empty imports");
  }
  const inst = new WebAssembly.Instance(mod);
  const exports = Object.keys(inst.exports).filter((k) => typeof inst.exports[k] === "function");

  return { name, src, wat: Buffer.from(wat, "utf8"), wasm, exports };
}

export async function buildAll({ write = false } = {}) {
  const manifest = {
    schema: "galerina.core-compiler.wasm-manifest.v1",
    compilerFlags: {
      requireVersionHeader: true,
      strictUnknownAsError: true,
      effectsMode: "production",
      target: "wasm-standalone",
    },
    modules: {},
    artifacts: {},
  };

  for (const name of MODULES) {
    const res = await compileModule(name);
    manifest.modules[name] = res.exports;
    const watPath = path.join(HERE, name + ".wat");
    const wasmPath = path.join(HERE, name + ".wasm");
    if (write) {
      fs.writeFileSync(watPath, res.wat);
      fs.writeFileSync(wasmPath, res.wasm);
    } else {
      if (!fs.readFileSync(watPath).equals(res.wat)) throw new Error(name + ".wat differs");
      if (!fs.readFileSync(wasmPath).equals(res.wasm)) throw new Error(name + ".wasm differs");
    }
    const srcBuf = Buffer.from(res.src, "utf8");
    manifest.artifacts["src/" + name + ".fungi"] = { bytes: srcBuf.length, sha256: sha256(srcBuf) };
    manifest.artifacts["wasm/" + name + ".wat"] = { bytes: res.wat.length, sha256: sha256(res.wat) };
    manifest.artifacts["wasm/" + name + ".wasm"] = { bytes: res.wasm.length, sha256: sha256(res.wasm) };
  }

  const manifestJson = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
  if (write) {
    fs.writeFileSync(MANIFEST_PATH, manifestJson);
  } else {
    if (!fs.readFileSync(MANIFEST_PATH).equals(manifestJson)) {
      throw new Error("build-manifest.json differs");
    }
  }
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write");
  const manifest = await buildAll({ write });
  console.log((write ? "Wrote" : "Verified") + " " + Object.keys(manifest.modules).length + " core-compiler WASM modules.");
}
