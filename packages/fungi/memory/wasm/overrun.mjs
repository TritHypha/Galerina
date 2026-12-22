import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

export const overrunSource=()=>readFileSync(new URL("../src/owner-overrun.fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
export async function buildOverrun(source=overrunSource()){
 return compile(source,"owner-overrun.fungi");
}
if(import.meta.main){
 const {wasm}=await buildOverrun();
 assert.deepEqual(wasm,readFileSync(new URL("./owner_overrun.wasm",import.meta.url)));
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)),[]);
 console.log("owner_overrun",wasm.length,sha(wasm));
}
