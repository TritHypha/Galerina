import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile, sha } from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildSecureMemoryHandles() {
  const source = readFileSync(new URL("../src/secure-memory-handles.fungi", import.meta.url), "utf8");
  return (await compile(source, "secure-memory-handles.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./secure_memory_handles.wasm", import.meta.url);
  const bytes = await buildSecureMemoryHandles();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("secure_memory_handles", bytes.length, sha(bytes), "imports=0", "exports=" + WebAssembly.Module.exports(mod).length);
}
