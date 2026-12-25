// _k3.mjs - Zero-import WASM K3 policy loader for @galerina/core-compiler-fungi (Stage 8).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const pipeline = loadWasm("compiler_pipeline_policy");
export const diagnostics = loadWasm("compiler_diagnostics_policy");
export const fixpoint = loadWasm("compiler_fixpoint_policy");
export const wasmModules = Object.freeze({ pipeline, diagnostics, fixpoint });

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return pipeline.conditionVerdictK3(condition ? 1 : 0) === 1;
}
