import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile, sha } from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildSecretZeroization() {
  const source = readFileSync(new URL("../src/secret-zeroization.fungi", import.meta.url), "utf8");
  return (await compile(source, "secret-zeroization.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./secret_zeroization.wasm", import.meta.url);
  const bytes = await buildSecretZeroization();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("secret_zeroization", bytes.length, sha(bytes), "imports=0");
}
