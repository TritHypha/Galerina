// Load only the reviewed, pinned generic hardware policy.
import fs from "node:fs";
import { createHash } from "node:crypto";

const PINS = Object.freeze({
  "src/generic_hardware_evidence.fungi": "81046cbd8b06e51472b812aaf9ad32fbdec6d363f55c9130c4094cb764f310e8",
  "wasm/generic_hardware_evidence.wat": "fcea735019ba2f21b1f505c64157ef7365b46766f0480c99e2020ffc537c2f83",
  "wasm/generic_hardware_evidence.wasm": "9be3422ee6f8097d5f2b6970fdbefbe10c971a155b394dd6230c0c68a52f430a",
});

export function loadPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const file = new URL("../" + name, import.meta.url);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error("generic hardware policy artifact type");
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("generic hardware policy pin mismatch");
    if (name.endsWith(".wasm")) wasm = bytes;
  }
  if (!wasm) throw new Error("generic hardware policy is missing");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("generic hardware policy imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}
