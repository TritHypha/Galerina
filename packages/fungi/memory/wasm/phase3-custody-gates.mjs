import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildPhase3CustodyGates() {
  const source = readFileSync(new URL("../src/phase3-custody-gates.fungi", import.meta.url), "utf8");
  return (await compile(source, "phase3-custody-gates.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./phase3_custody_gates.wasm", import.meta.url);
  const bytes = await buildPhase3CustodyGates();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("phase3_custody_gates", bytes.length, sha(bytes), "imports=0");
}
