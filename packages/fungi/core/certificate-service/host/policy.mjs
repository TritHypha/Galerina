import fs from "node:fs";
import { createHash } from "node:crypto";

const PINS = Object.freeze({
  "src/certificate_service.fungi": "f6c4332a12f567a31ca9070af12f0f429048b63cbe67fe33ec6e6515cd739474",
  "wasm/certificate_service.wat": "3151e82c67871c61982f104dbeb38b9f06f4fe51c8aef572879880a361b4aff5",
  "wasm/certificate_service.wasm": "aba59cf0e13a352a970e268277b47669615c3468fb7d8a4aff070f51680c6f30",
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
