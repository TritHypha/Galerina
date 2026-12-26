import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile, sha } from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildCrossRepoParityGate() {
  const source = readFileSync(new URL("../src/cross-repo-parity-gate.fungi", import.meta.url), "utf8");
  return (await compile(source, "cross-repo-parity-gate.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./cross_repo_parity_gate.wasm", import.meta.url);
  const bytes = await buildCrossRepoParityGate();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("cross_repo_parity_gate", bytes.length, sha(bytes), "imports=0");
}
