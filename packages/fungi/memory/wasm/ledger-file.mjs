import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildLedgerFile() {
  const source = readFileSync(new URL("../src/owner-ledger-file.fungi", import.meta.url), "utf8");
  return (await compile(source, "owner-ledger-file.fungi")).wasm;
}

if (import.meta.main) {
  const bytes = await buildLedgerFile();
  assert.deepEqual(bytes, readFileSync(new URL("./owner_ledger_file.wasm", import.meta.url)));
  console.log("owner_ledger_file", bytes.length, sha(bytes));
}
