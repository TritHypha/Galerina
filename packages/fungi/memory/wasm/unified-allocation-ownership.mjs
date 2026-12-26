import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile, sha } from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildUnifiedAllocationOwnership() {
  const source = readFileSync(new URL("../src/unified-allocation-ownership.fungi", import.meta.url), "utf8");
  return (await compile(source, "unified-allocation-ownership.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./unified_allocation_ownership.wasm", import.meta.url);
  const bytes = await buildUnifiedAllocationOwnership();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("unified_allocation_ownership", bytes.length, sha(bytes), "imports=0");
}
