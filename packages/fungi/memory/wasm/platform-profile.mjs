import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildPlatformProfile() {
  const source = readFileSync(new URL("../src/platform-profile.fungi", import.meta.url), "utf8");
  return (await compile(source, "platform-profile.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildPlatformProfile();
  assert.deepEqual(bytes, readFileSync(new URL("./platform_profile.wasm", import.meta.url)));
  console.log("platform_profile", bytes.length, sha(bytes));
}
