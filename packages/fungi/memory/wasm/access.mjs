// Compile the ACL and its enforcement boundary separately from the original owner pin.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

const read = path => readFileSync(new URL(path,import.meta.url),"utf8").replaceAll("\r\n","\n");

export function accessSource() {
 const acl = read("../../core/k3-acl/src/k3_acl.fungi");
 const entry = read("../src/owner-access.fungi");
 const directive = 'import "../../core/k3-acl/src/k3_acl.fungi"';
 assert.deepEqual(entry.split("\n").filter(line=>line.startsWith("import ")),[directive]);
 return entry.replace(directive,()=>acl.replace(/^@version 1\n/,""));
}

export async function buildAccess() {
 return (await compile(accessSource(),"owner-access.fungi")).wasm;
}

if(import.meta.main) {
 const bytes=await buildAccess();
 assert.deepEqual(bytes,readFileSync(new URL("./owner_access.wasm",import.meta.url)));
 console.log("owner_access",bytes.length,sha(bytes));
}
