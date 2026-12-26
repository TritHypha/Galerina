import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildK3AclCallerGate() {
  const source = readFileSync(new URL("../src/k3-acl-caller-gate.fungi", import.meta.url), "utf8");
  return (await compile(source, "k3-acl-caller-gate.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./k3_acl_caller_gate.wasm", import.meta.url);
  const bytes = await buildK3AclCallerGate();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("k3_acl_caller_gate", bytes.length, sha(bytes), "imports=0");
}
