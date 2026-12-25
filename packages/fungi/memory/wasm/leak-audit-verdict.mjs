import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {compile, sha} from "../../core/tensor-plugin/wasm/build.mjs";

export async function buildLeakAuditVerdict() {
  const source = readFileSync(new URL("../src/leak-audit-verdict.fungi", import.meta.url), "utf8");
  return (await compile(source, "leak-audit-verdict.fungi")).wasm;
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const bytes = await buildLeakAuditVerdict();
  const outUrl = new URL("./leak_audit_verdict.wasm", import.meta.url);
  if (write) {
    writeFileSync(outUrl, bytes);
  } else {
    assert.deepEqual(bytes, readFileSync(outUrl));
  }
  console.log("leak_audit_verdict", bytes.length, sha(bytes));
}
