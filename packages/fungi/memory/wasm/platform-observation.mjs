import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildPlatformObservation() {
  const source = readFileSync(new URL("../src/platform-observation.fungi", import.meta.url), "utf8");
  return (await compile(source, "platform-observation.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildPlatformObservation();
  assert.deepEqual(bytes, readFileSync(new URL("./platform_observation.wasm", import.meta.url)));
  console.log("platform_observation", bytes.length, sha(bytes));
}
