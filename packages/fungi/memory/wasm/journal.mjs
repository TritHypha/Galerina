import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildJournal() {
  const source = readFileSync(new URL("../src/owner-journal.fungi", import.meta.url), "utf8");
  return (await compile(source, "owner-journal.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const wasmUrl = new URL("./owner_journal.wasm", import.meta.url);
  const bytes = await buildJournal();
  if (write) {
    writeFileSync(wasmUrl, bytes);
  }
  assert.deepEqual(bytes, readFileSync(wasmUrl));
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  console.log("owner_journal", bytes.length, sha(bytes), "imports=0");
}
