import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildMemoryFolderAllowlist() {
  const source = readFileSync(new URL("../src/memory-folder-allowlist.fungi", import.meta.url), "utf8");
  return (await compile(source, "memory-folder-allowlist.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const bytes = await buildMemoryFolderAllowlist();
  const outUrl = new URL("./memory_folder_allowlist.wasm", import.meta.url);
  if (write) {
    writeFileSync(outUrl, bytes);
  } else {
    assert.deepEqual(bytes, readFileSync(outUrl));
  }
  console.log("memory_folder_allowlist", bytes.length, sha(bytes));
}
