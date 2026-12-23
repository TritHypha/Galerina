import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

export const recoverySource=()=>readFileSync(new URL("../src/owner-recovery.fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
export async function buildRecovery(){
 return (await compile(recoverySource(),"owner-recovery.fungi")).wasm;
}
if(import.meta.main){
 const bytes=await buildRecovery();
 assert.deepEqual(bytes,readFileSync(new URL("./owner_recovery.wasm",import.meta.url)));
 console.log("owner_recovery",bytes.length,sha(bytes));
}
