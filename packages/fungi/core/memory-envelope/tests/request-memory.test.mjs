import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const source=readFileSync(new URL("../src/request-memory.fungi",import.meta.url),"utf8");
const {exports:gate}=await compile(source,"request-memory.fungi");

function reference([ceiling,retained,snapshots,proofs,workers,results,complete,disjoint]){
 if(complete===-1 || disjoint===-1)return -1;
 if(complete!==1 || disjoint!==1)return 0;
 if(ceiling<1 || [retained,snapshots,proofs,workers,results].some(n=>n<0))return 0;
 const total=[retained,snapshots,proofs,workers,results].reduce((sum,n)=>sum+BigInt(n),0n);
 return total>BigInt(ceiling)?-1:1;
}

test("whole-request accounting checks each disjoint component at the boundary",()=>{
 for(const row of [
  [10,1,2,3,2,2,1,1],[10,1,2,3,2,3,1,1],
  [2147483647,2147483643,1,1,1,1,1,1],
  [2147483647,2147483647,2147483647,0,0,0,1,1],
  [10,0,0,0,0,0,0,1],[10,0,0,0,0,0,1,0],
  [10,0,0,0,0,0,-1,0],[10,-1,0,0,0,0,1,1],
 ])assert.equal(gate.requestMemoryK3(...row),reference(row),JSON.stringify(row));
});

test("whole-request accounting matches exact integer sums across boundary combinations",()=>{
 const values=[-1,0,1,7,2147483647];
 let cases=0;
 for(const ceiling of [0,1,7,2147483647])
 for(const retained of values)for(const snapshots of values)for(const proofs of values)
 for(const workers of values)for(const results of values)
 for(const complete of [-1,0,1,2])for(const disjoint of [-1,0,1,2]){
  const row=[ceiling,retained,snapshots,proofs,workers,results,complete,disjoint];
  assert.equal(gate.requestMemoryK3(...row),reference(row),JSON.stringify(row));
  cases++;
 }
 assert.equal(cases,200000);
});
