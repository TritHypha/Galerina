import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compile, sha } from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildTwoPhaseCommit() {
  const source = readFileSync(new URL("../src/two-phase-commit.fungi", import.meta.url), "utf8");
  return (await compile(source, "two-phase-commit.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./two_phase_commit.wasm", import.meta.url);
  const bytes = await buildTwoPhaseCommit();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("two_phase_commit", bytes.length, sha(bytes), "imports=0");
}
