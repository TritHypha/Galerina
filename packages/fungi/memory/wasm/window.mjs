// Rebuild just the pure clock functions used by the controller. Never rewrite a pin.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../core/tensor-plugin/wasm/build.mjs";

const source=name=>readFileSync(new URL("../src/"+name+".fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
function unit(text,ids){
 const rows=[...text.matchAll(/^pure flow (\w+)\([\s\S]*?^\{\n[\s\S]*?^\}/gm)];
 return ids.map(id=>{
  const selected=rows.filter(r=>r[1]===id);
  assert.equal(selected.length,1,id);
  return selected[0][0];
 });
}
export function windowSource(){
 const clock=source("monotonic-time");
 assert.deepEqual(clock.split("\n").filter(row=>row.startsWith("import ")),['import "./c-boundary.fungi"']);
 return ["@version 1",
  ...unit(source("c-boundary"),["readForeignBoundedInteger","readForeignLength","readForeignBool"]),
  ...unit(clock,["mintFromClock","remainingReason","ownerWindowK3"])
 ].join("\n")+"\n";
}
export async function buildWindow(){
 return (await compile(windowSource(),"monotonic-time.fungi")).wasm;
}
if(import.meta.main){
 const bytes=await buildWindow();
 assert.deepEqual(bytes,readFileSync(new URL("./owner_window.wasm",import.meta.url)));
 console.log("owner_window",bytes.length,sha(bytes));
}
