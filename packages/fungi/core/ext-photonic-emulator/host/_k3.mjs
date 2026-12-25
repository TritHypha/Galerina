// _k3.mjs - Zero-import WASM K3 policy loader for @galerina/ext-photonic-emulator (Product Batch 5).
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

export const contractPolicy = loadWasm("ext_photonic_emulator_contract_policy");
export const wasmModules = Object.freeze({ contractPolicy });

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}
