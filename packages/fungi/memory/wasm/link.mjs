import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";
import assert from "node:assert/strict";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8").replaceAll("\r\n","\n");
export const core=["memory-envelope","memory-lifecycle","post-mr30-b5"];
const files=core.map(name=>name.replaceAll("-","_"));
const stages=[["secret-arena","arenaOwnerK3"],["cleanup-evidence","cleanupOwnerK3"],["region-keys","regionOwnerK3"],["release-commit-point","commitOwnerK3"],["release-idempotency","retryOwnerK3"],["kernel","kernelOwnerK3"],["auth-verify-e2e","authOwnerK3"],["monotonic-time","timeOwnerK3"],["int-narrowing","widthOwnerK3"],["c-boundary","spanOwnerK3"]];

// Link just the owner-facing pure exports. Legacy modules also contain duplicate
// helper names, host ports and packed diagnostic functions outside this interface.
export function link(){
 const root=read("../src/owner-policy.fungi");
 const imports=Array.from(root.matchAll(/^import "([^"]+)"$/gm),x=>x[1]);
 const sources=core.map((name,i)=>{
  const path="../../core/"+name+"/src/"+files[i]+".fungi";
  assert.equal(imports[i],path);
  return read("../src/"+path).replace(/^@version 1/,"");
 });
 for(const [i,[name,id]] of stages.entries()){
  const path="./"+name+".fungi";
  assert.equal(imports[i+3],path);
  const unit=read("../src/"+path);
  const names=name==="c-boundary"?["readForeignBoundedInteger"]:name==="release-commit-point"?["releaseGuard"]:[id];
  for(const symbol of names){
  const start=unit.indexOf("pure flow "+symbol+"(");
  assert.ok(start>=0);
  const body=unit.slice(start,unit.indexOf("\n}",unit.indexOf("\n{",start))+2);
  // The shared legacy packer accepts an unbounded Int. Link the bounded
  // equivalent for this guard's listed reason codes only.
  sources.push(symbol==="releaseGuard"?body.replaceAll("return finish(","return ownerFinish("):body);
  }
 }
 assert.equal(imports.length,core.length+stages.length);
 return ["@version 1",...sources,root.replace(/^(@version 1|import .*)$/gm,"")].join("\n");
}
export async function build(write=false){
 const names=[...files,"owner_policy"];
 for(const [i,name] of names.entries()){
  const target=i<3?"../../core/"+core[i]+"/wasm/"+name+".wasm":"./owner_policy.wasm";
  const source=i<3?read("../../core/"+core[i]+"/src/"+name+".fungi"):link();
  const {wasm}=await compile(source,name+".fungi");
  const dest=new URL(target,import.meta.url);
  if(write&&i===3)writeFileSync(dest,wasm);
  assert.ok(wasm.equals(readFileSync(dest)),name+" differs");
  console.log(name,wasm.length,createHash("sha256").update(wasm).digest("hex"));
 }
}
if(import.meta.main)await build(process.argv[2]==="--write");
