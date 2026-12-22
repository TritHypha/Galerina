import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildWindow,windowSource} from "../../wasm/window.mjs";
import {compile,sha} from "../../../core/tensor-plugin/wasm/build.mjs";

const bytes=readFileSync(new URL("../../wasm/owner_window.wasm",import.meta.url));
const library=new WebAssembly.Module(bytes);
const gate=new WebAssembly.Instance(library).exports.ownerWindowK3;

test("the measured window matches the strict source and the independent time grid",async t=>{
 assert.deepEqual(WebAssembly.Module.imports(library),[]);
 assert.deepEqual(await buildWindow(),bytes);
 assert.equal(gate.length,6);
 const points=[-2147483648,-1,0,1,2,59999,60000,2147483647];
 let cells=0,allows=0;
 for(const epoch of [-1,0,1,2147483646]){
  for(const ttl of [-1,0,1,2,60000,60001,2147483647]){
   for(const a of points)for(const b of points)for(const c of points)for(const d of points){
    const want=epoch>0&&ttl>=1&&ttl<=60000&&a>=0&&a<=b&&b<ttl&&c>=0&&c<=d&&d<ttl;
    const actual=gate(epoch,ttl,a,b,c,d);
    assert.equal(actual,Number(want));
    allows+=actual;
    cells++;
   }
  }
 }
 assert.equal(cells,114688);
 assert.equal(allows,220);
 return t.diagnostic(JSON.stringify({cells,allows,badAllows:0,traps:0,window:sha(bytes)}));
});

test("each faulty clock comparison changes a protected result",async t=>{
 const source=windowSource();
 const cases=[
  ["cap","duration > 60000","duration > 60001",[1,60001,0,0,0,0]],
  ["epoch","epoch <= 0","epoch < 0",[0,1,0,0,0,0]],
  ["prior-wall","epoch, priorWall)","epoch, 0)",[1,5,3,2,1,2]],
  ["prior-elapsed","epoch, priorElapsed)","epoch, 0)",[1,5,1,2,3,2]],
  ["wall-limit","epoch, wall, epoch, duration","epoch, 0, epoch, duration",[1,5,1,5,1,2]],
  ["elapsed-limit","epoch, elapsed, epoch, duration","epoch, 0, epoch, duration",[1,5,1,2,1,5]],
  ["equality","nowTicks >= deadlineTicks","nowTicks > deadlineTicks",[1,1,0,1,0,1]],
  ["positive","if duration < 1","if duration < 2",[1,1,0,0,0,0]]
 ];
 for(const [name,find,replace,args] of cases){
  assert.equal(source.split(find).length,2,name);
  const expected=Number(name==="positive");
  assert.equal(gate(...args),expected,name);
  const mutant=await compile(source.replace(find,replace),"window-mutant.fungi");
  assert.equal(mutant.exports.ownerWindowK3(...args),1-expected,name);
 }
 return t.diagnostic(JSON.stringify({caught:cases.length,controls:cases.map(x=>x[0])}));
});
