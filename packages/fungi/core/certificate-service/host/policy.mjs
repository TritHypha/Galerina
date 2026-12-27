import fs from "node:fs";
import { createHash } from "node:crypto";

const PINS = Object.freeze({
  "src/certificate_service.fungi": "b5e9a48e05067dc5f4cc3a50def122f8eb18ef4164a8b8936d8163d55a59e433",
  "wasm/certificate_service.wat": "1c2c9cf493558a1c8261f2f8e43dbe7db61ed8d99854c3f64e650aa8368bca9b",
  "wasm/certificate_service.wasm": "7628a97b9c84809351b572dd4aac9edd7472c64f10fb4e6ce7b885a5a7a5251f",
});

export function loadCertificateServicePolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const file = new URL("../" + name, import.meta.url);
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error("certificate service policy artifact type");
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("certificate service policy pin mismatch");
    if (name.endsWith(".wasm")) wasm = bytes;
  }
  if (!wasm) throw new Error("certificate service policy is missing");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("certificate service policy imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}
