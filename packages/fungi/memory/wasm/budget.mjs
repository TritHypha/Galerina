// Compile the page budget separately from the original owner pin.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

const read = path => readFileSync(new URL(path,import.meta.url),"utf8").replaceAll("\r\n","\n");

export function budgetSource() {
 const envelope = read("../../core/memory-envelope/src/memory_envelope.fungi");
 const request = read("../../core/memory-envelope/src/request-memory.fungi");
 const entry = read("../src/owner-budget.fungi");
 const directive = 'import "../../core/memory-envelope/src/memory_envelope.fungi"';
 const requestDirective = 'import "../../core/memory-envelope/src/request-memory.fungi"';
 assert.deepEqual(entry.split("\n").filter(line=>line.startsWith("import ")),[directive,requestDirective]);
 return entry.replace(directive,()=>envelope.replace(/^@version 1\n/,""))
  .replace(requestDirective,()=>request.replace(/^@version 1\n/,""));
}

export async function buildBudget() {
 return (await compile(budgetSource(),"owner-budget.fungi")).wasm;
}

if(import.meta.main) {
 const bytes=await buildBudget();
 assert.deepEqual(bytes,readFileSync(new URL("./owner_budget.wasm",import.meta.url)));
 console.log("owner_budget",bytes.length,sha(bytes));
}
