import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const root=fileURLToPath(new URL("../../../../../",import.meta.url));
const slide=process.env.SLIDE_ROOT||resolve(root,"..","SLIDE");
const file=fileURLToPath(new URL("../src/linear-range64.fungi",import.meta.url));
const check=spawnSync(process.execPath,["galerina.mjs","check",file,"--strict-types","--strict-governance"],
 {cwd:root,encoding:"utf8",timeout:30000});
assert.equal(check.status,0,check.stdout+check.stderr);
const source=readFileSync(file,"utf8");
const {exports:wasm,wasm:bytes}=await compile(source,"linear-range64.fungi");
const {checkLinearRange}=await import(pathToFileURL(resolve(slide,"src/linear-memory-bounds.mjs")).href);

test("bounded signed carriers agree with SLIDE linear ranges",()=>{
 const page=65536n,max32=1n<<32n,max=(1n<<63n)-1n;
 const memories=[0n,1n,page-1n,page,page+1n,2n*page,max32,max32+page,(max/page)*page];
 let count=0;
 for(const bits of [32,64])for(const memory of memories){
  const points=[0n,1n,page-1n,page,memory,memory+1n,max32-1n,max32,max];
  for(const start of points)for(const length of points){
   const actual=wasm.linearRange64(bits,start,length,memory);
   const reference=checkLinearRange({indexType:bits===32?"i32":"i64",start,length,memoryBytes:memory});
   assert.equal(actual,reference.verdict,JSON.stringify([bits,String(start),String(length),String(memory)]));
   count++;
  }
 }
 assert.equal(count,1458);
 console.log("range comparisons",count);
});

test("signed carrier limits, exact end and overflow are explicit",()=>{
 assert.equal(wasm.linearRange64(32,65536n,0n,65536n),1);
 assert.equal(wasm.linearRange64(32,65536n,1n,65536n),-1);
 assert.equal(wasm.linearRange64(32,1n<<32n,0n,1n<<32n),-1);
 const max=(1n<<63n)-1n,aligned=(max/65536n)*65536n;
 assert.equal(wasm.linearRange64(64,aligned,0n,aligned),1);
 assert.equal(wasm.linearRange64(64,aligned,max,aligned),-1);
 for(const args of [[0,0n,0n,0n],[64,-1n,0n,0n],[64,0n,-1n,0n],[64,0n,0n,-1n]]){
  assert.equal(wasm.linearRange64(...args),-1);
 }
});

test("range module is reproducible and has no imports",async()=>{
 const again=await compile(source,"linear-range64.fungi");
 assert.deepEqual(again.wasm,bytes);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)),[]);
});
