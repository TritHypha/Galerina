import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildFolderAudit() {
  const source = readFileSync(new URL("../src/memory-folder-audit.fungi", import.meta.url), "utf8");
  return (await compile(source, "memory-folder-audit.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildFolderAudit();
  assert.deepEqual(bytes, readFileSync(new URL("./memory_folder_audit.wasm", import.meta.url)));
  console.log("memory_folder_audit", bytes.length, sha(bytes));
}
