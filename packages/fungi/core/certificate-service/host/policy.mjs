import fs from "node:fs";
import { createHash } from "node:crypto";

const PINS = Object.freeze({
  "src/certificate_service.fungi": "db36b2d71a2c8574a8466425e568ad1f9d24bef3dc0c3fb079cfecec736e2576",
  "wasm/certificate_service.wat": "35e0bacea6859f36379a5c5f3ec25d2012bdb7bc9fb264d42dd6e390ad52d0b3",
  "wasm/certificate_service.wasm": "319160173c46f27e516f99c1c6d3e7823992fa4a8eea079ce81399b8e8cf7375",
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
