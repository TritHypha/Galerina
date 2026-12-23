import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const root=fileURLToPath(new URL("../../../../../",import.meta.url));
const slide=process.env.SLIDE_ROOT||resolve(root,"..","SLIDE");
const file=fileURLToPath(new URL("../src/checked-int64-arithmetic.fungi",import.meta.url));
const check=spawnSync(process.execPath,["galerina.mjs","check",file,"--strict-types","--strict-governance"],
 {cwd:root,encoding:"utf8",timeout:30000});
assert.equal(check.status,0,check.stdout+check.stderr);
const {exports:wasm}=await compile(readFileSync(file,"utf8"),"checked-int64-arithmetic.fungi");
const {executeV2CInt64}=await import(pathToFileURL(resolve(slide,"src/v2c-int64-executor.mjs")).href);
const {prepareV2FWasmInt64Adapter,executeV2FWasmInt64Adapter}=await import(
 pathToFileURL(resolve(slide,"src/v2f-wasm-int64-adapter.mjs")).href);
const prepared=prepareV2FWasmInt64Adapter();
assert.equal(prepared.verdict,1);
const min=-(1n<<63n),max=(1n<<63n)-1n;
const operations={ADD:wasm.signedAdd64,SUB:wasm.signedSubtract64,
 MUL:wasm.signedMultiply64,DIV:wasm.signedDivide64};
function expected(op,a,b){
 if(op==="DIV"&&b===0n)return {evidence:-1};
 let value;
 if(op==="ADD")value=a+b;
 if(op==="SUB")value=a-b;
 if(op==="MUL")value=a*b;
 if(op==="DIV")value=a/b;
 if(value<min||value>max)return {evidence:-1};
 return {evidence:1,value};
}
function invoke(fn,a,b){
 const ptr=fn(a,b);
 const view=new DataView(wasm.memory.buffer);
 assert.ok(Number.isInteger(ptr)&&ptr>=0&&ptr+16<=view.byteLength);
 const evidence=view.getInt32(ptr,true);
 if(evidence!==1)return {evidence};
 return {evidence,value:view.getBigInt64(ptr+8,true)};
}
test("checked Int64 arithmetic matches exact BigInt and both SLIDE profiles",()=>{
 const values=[min,min+1n,-(1n<<32n),-3037000500n,-3037000499n,-2n,-1n,0n,
  1n,2n,3037000499n,3037000500n,1n<<32n,max-1n,max];
 let count=0,refused=0;
 for(const [op,fn] of Object.entries(operations))for(const a of values)for(const b of values){
  const wanted=expected(op,a,b);
  assert.deepEqual(invoke(fn,a,b),wanted,op+" "+a+" "+b);
  const request={type:"Int64",op,left:a,right:b};
  for(const result of [executeV2CInt64(request),executeV2FWasmInt64Adapter(prepared.artifact,request)]){
   assert.equal(result.authorityReleased,false);
   if(wanted.evidence===1){
    assert.equal(result.status,"SUCCEEDED",op);
    assert.equal(result.value,wanted.value,op);
   }else{
    assert.equal(result.status,"FAILED",op);
    assert.equal(result.valueBytes.length,0);
   }
  }
  count++;
  if(wanted.evidence===-1)refused++;
 }
 assert.equal(count,900);
 assert.ok(refused>0);
 console.log(JSON.stringify({count,refused}));
});

test("deterministic signed Int64 samples preserve checked results",()=>{
 let state=0x123456789abcdef0n;
 function next(){
  state=BigInt.asUintN(64,state*6364136223846793005n+1442695040888963407n);
  return BigInt.asIntN(64,state);
 }
 let count=0;
 for(let i=0;i<128;i++){
  const a=next(),b=next();
  const factor=BigInt.asIntN(32,b);
  for(const [op,fn] of Object.entries(operations)){
   for(const right of [b,factor]){
    assert.deepEqual(invoke(fn,a,right),expected(op,a,right),op+" "+a+" "+right);
    count++;
   }
  }
 }
 assert.equal(count,1024);
});