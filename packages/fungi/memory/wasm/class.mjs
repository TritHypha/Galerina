// Independently rebuild the admission precheck without writing installed modules.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

export const classSource=()=>readFileSync(new URL("../src/owner-class.fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
export async function buildClass(){
 return (await compile(classSource(),"owner-class.fungi")).wasm;
}
if(import.meta.main){
 const wasm=await buildClass();
 assert.deepEqual(wasm,readFileSync(new URL("./owner_class.wasm",import.meta.url)));
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)),[]);
 console.log("owner_class",wasm.length,sha(wasm));
}
