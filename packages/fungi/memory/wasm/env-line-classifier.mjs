import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildEnvLineClassifier() {
  const source = readFileSync(new URL("../src/env-line-classifier.fungi", import.meta.url), "utf8");
  return (await compile(source, "env-line-classifier.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const bytes = await buildEnvLineClassifier();
  const outUrl = new URL("./env_line_classifier.wasm", import.meta.url);
  if (write) {
    writeFileSync(outUrl, bytes);
  } else {
    assert.deepEqual(bytes, readFileSync(outUrl));
  }
  console.log("env_line_classifier", bytes.length, sha(bytes));
}
