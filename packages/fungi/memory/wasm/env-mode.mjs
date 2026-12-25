import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildEnvMode() {
  const source = readFileSync(new URL("../src/env-mode.fungi", import.meta.url), "utf8");
  return (await compile(source, "env-mode.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildEnvMode();
  assert.deepEqual(bytes, readFileSync(new URL("./env_mode.wasm", import.meta.url)));
  console.log("env_mode", bytes.length, sha(bytes));
}
