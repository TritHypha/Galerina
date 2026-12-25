import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildHexDigest() {
  const source = readFileSync(new URL("../src/hex-digest.fungi", import.meta.url), "utf8");
  return (await compile(source, "hex-digest.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const bytes = await buildHexDigest();
  const outUrl = new URL("./hex_digest.wasm", import.meta.url);
  if (write) {
    writeFileSync(outUrl, bytes);
  } else {
    assert.deepEqual(bytes, readFileSync(outUrl));
  }
  console.log("hex_digest", bytes.length, sha(bytes));
}
