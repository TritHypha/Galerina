import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const bytes=readFileSync(new URL("../../wasm/owner_policy.wasm",import.meta.url));
const gate=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;

test("ledger transitions require proof for dispatch and release, and retain quarantine",()=>{
 const edges=new Set(["1:2","2:3","1:5","3:5"]);
 let cases=0;
 for(const from of [-2147483648,-1,0,1,2,3,4,5,6,2147483647]){
  for(const to of [-1,0,1,2,3,4,5,6]){
   for(const proof of [-2147483648,-1,0,1,2,2147483647]){
    let expected=-1;
    if(proof < -1 || proof > 1)expected=0;
    else if(from>=1 && from<=3 && to===4)expected=1;
    else if(edges.has(from+":"+to))expected=proof;
    assert.equal(gate.ownerTransitionK3(from,to,proof),expected,JSON.stringify([from,to,proof]));
    cases++;
   }
  }
 }
 assert.equal(cases,480);
});
