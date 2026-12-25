import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildJournal() {
  const source = readFileSync(new URL("../src/owner-journal.fungi", import.meta.url), "utf8");
  return (await compile(source, "owner-journal.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildJournal();
  assert.deepEqual(bytes, readFileSync(new URL("./owner_journal.wasm", import.meta.url)));
  console.log("owner_journal", bytes.length, sha(bytes));
}
