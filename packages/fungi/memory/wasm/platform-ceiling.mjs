import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildPlatformCeiling() {
  const source = readFileSync(new URL("../src/platform-ceiling.fungi", import.meta.url), "utf8");
  return (await compile(source, "platform-ceiling.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildPlatformCeiling();
  assert.deepEqual(bytes, readFileSync(new URL("./platform_ceiling.wasm", import.meta.url)));
  console.log("platform_ceiling", bytes.length, sha(bytes));
}
