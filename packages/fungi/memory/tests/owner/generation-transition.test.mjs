import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const bytes=readFileSync(new URL("../../wasm/owner_policy.wasm",import.meta.url));
const gate=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;

test("owner policy issues exactly one next generation for a current identity",()=>{
 for(const generation of [1,2,1024,2147483645]){
  assert.equal(gate.ownerNextGeneration(1,1,4,4,generation,generation,1),generation+1);
 }
 for(const row of [
  [2,1,4,4,1,1,1],[1,1,5,4,1,1,1],[1,1,4,4,1,2,1],
  [1,1,4,4,0,0,1],[1,1,4,4,2147483646,2147483646,1],
  [1,1,4,4,2147483647,2147483647,1],[1,1,4,4,1,1,0],
  [1,1,4,4,1,1,-1],[1,1,4,4,1,1,2],
 ])assert.equal(gate.ownerNextGeneration(...row),0);
});

test("lease handoff binds issuer, allocation and the exact successor",()=>{
 let checked=0;
 for(const generation of [1,2,1024,2147483645])
 for(const owner of [1,2])
 for(const allocation of [4,5])
 for(const current of [0,generation,generation+1,2147483647]){
  const actual=gate.ownerLeaseBindingK3(owner,1,allocation,4,generation,current,1);
  const expected=owner===1&&allocation===4&&current===generation+1?1:-1;
  assert.equal(actual,expected,JSON.stringify({owner,allocation,generation,current}));
  checked++;
 }
 assert.equal(checked,64);
 for(const evidence of [-2147483648,-128,-1,0,2,2147483647]){
  assert.notEqual(gate.ownerLeaseBindingK3(1,1,4,4,1,2,evidence),1);
 }
 for(const generation of [-2147483648,0,2147483646,2147483647]){
  assert.equal(gate.ownerLeaseBindingK3(1,1,4,4,generation,2,1),-1);
 }
 assert.equal(gate.ownerLeaseBindingK3(1,1,4,4,2147483645,2147483646,1),1);
});