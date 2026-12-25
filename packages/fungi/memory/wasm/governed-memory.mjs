import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildGovernedMemory() {
  const source = readFileSync(new URL("../src/governed-memory.fungi", import.meta.url), "utf8");
  return (await compile(source, "governed-memory.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildGovernedMemory();
  assert.deepEqual(bytes, readFileSync(new URL("./governed_memory.wasm", import.meta.url)));
  console.log("governed_memory", bytes.length, sha(bytes));
}
