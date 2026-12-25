import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_PATH = path.resolve(HERE, "..", "wasm", "deno_adapter_policy.wasm");

let cached = null;

export function loadDenoAdapterPolicy() {
  if (cached !== null) {
    return cached;
  }
  const bytes = fs.readFileSync(WASM_PATH);
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("deno_adapter_policy.wasm must have zero imports");
  }
  const inst = new WebAssembly.Instance(mod, {});
  cached = inst.exports;
  return cached;
}
