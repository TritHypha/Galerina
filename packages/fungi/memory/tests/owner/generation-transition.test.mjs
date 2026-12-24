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
 ])assert.equal(gate.ownerNextGeneration(...row),-1);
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

test("ownerNextGenerationK3 separates the K3 verdict from the next generation value",()=>{
 for(const generation of [1,2,1024,2147483645]){
  assert.equal(gate.ownerNextGenerationK3(1,1,4,4,generation,generation,1),1);
  assert.equal(gate.ownerNextGeneration(1,1,4,4,generation,generation,1),generation+1);
 }
 // UNKNOWN: missing, denied-form or unlisted evidence never issues a successor.
 for(const evidence of [-2147483648,-128,-1,0,2,2147483647]){
  assert.equal(gate.ownerNextGenerationK3(1,1,4,4,1,1,evidence),0,String(evidence));
  assert.equal(gate.ownerNextGeneration(1,1,4,4,1,1,evidence),-1,String(evidence));
 }
 // DENY: mismatched identity, non-positive generation, or terminal generation.
 for(const row of [
  [2,1,4,4,1,1,1],[1,1,5,4,1,1,1],[1,1,4,4,1,2,1],
  [1,1,4,4,0,0,1],[1,1,4,4,-1,-1,1],
  [1,1,4,4,2147483646,2147483646,1],[1,1,4,4,2147483647,2147483647,1],
 ]){
  assert.equal(gate.ownerNextGenerationK3(...row),-1,JSON.stringify(row));
  assert.equal(gate.ownerNextGeneration(...row),-1,JSON.stringify(row));
 }
 // The data result is never the K3 UNKNOWN value 0, and DENY stays distinct from UNKNOWN.
 let checked=0;
 for(const owner of [0,1,2])for(const allocation of [0,4,5])
 for(const generation of [-1,0,1,2,2147483645,2147483646,2147483647])
 for(const expectedGeneration of [1,2])for(const evidence of [-1,0,1,2]){
  const row=[owner,1,allocation,4,generation,expectedGeneration,evidence];
  const verdict=gate.ownerNextGenerationK3(...row);
  const value=gate.ownerNextGeneration(...row);
  assert.ok([-1,0,1].includes(verdict),JSON.stringify(row));
  assert.notEqual(value,0,JSON.stringify(row));
  if(verdict===1)assert.equal(value,generation+1,JSON.stringify(row));
  if(verdict!==1)assert.equal(value,-1,JSON.stringify(row));
  checked++;
 }
 assert.equal(checked,504);
});
