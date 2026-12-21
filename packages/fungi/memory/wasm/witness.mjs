import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

export const witnessSource=()=>readFileSync(new URL("../src/owner-witness.fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
export async function buildWitness() {
 return (await compile(witnessSource(),"owner-witness.fungi")).wasm;
}
if(import.meta.main){
 const bytes=await buildWitness();
 assert.deepEqual(bytes,readFileSync(new URL("./owner_witness.wasm",import.meta.url)));
 console.log("owner_witness",bytes.length,sha(bytes));
}
