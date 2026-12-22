// Independent oracle and synthetic probes for the isolated Galerina review.
// These tests exercise the emitted module. They cannot release a credential.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const file="operation-handoff.fungi";
const source=readFileSync(new URL("../src/"+file, import.meta.url),"utf8").replaceAll("\r\n","\n");
const build=await compile(source,file);
const api=build.exports;
const unknown=-128;
const yes=[1,1,1,1,1,1,1,1];
const values=[-1,unknown,1];
const pairs=[[0,0],[1,1],[1,2],[2,1],[-1,0],[0,-1],[-1,-1],
 [2147483647,2147483647],[2147483647,0],[-2147483648,2147483647]];

function expected([start,last,...flags]){
 if(start<0||last<0)return -1;
 if(!flags.every(v=>v===1||v===unknown))return -1;
 if(flags[0]===1&&start!==last)return -1;
 if(flags.includes(unknown))return unknown;
 return 1;
}
function check(row,independent){
 const evidence=expected(row);
 const outcome=api.handoffEvidence(...row);
 assert.equal(outcome,evidence);
 const exit=api.handoffExit(...row,independent);
 if(evidence===1&&independent===1){assert.equal(exit,1);return 1;}
 assert.equal(exit,-1);
 return 0;
}

test("the operation review compiles twice without imports or mutable global exports",async()=>{
 assert.deepEqual((await compile(source,file)).wasm,build.wasm);
 const module=new WebAssembly.Module(build.wasm);
 assert.deepEqual(WebAssembly.Module.imports(module),[]);
 assert.equal(WebAssembly.Module.exports(module).some(e=>e.kind==="global"),false);
 console.log("operation handoff wasm",sha(build.wasm));
 return;
});

test("M05 signed observations, epoch boundaries, malformed frames and independent exits",()=>{
 let cells=0,positives=0;
 for(const pair of pairs){
  for(let i=0;i<729;i++){
   const row=[...pair,...Array.from({length:6},(_,j)=>values[Math.floor(i/(3**j))%3])];
   for(const independent of [...values,0]){
    positives+=check(row,independent);
    cells++;
    continue;
   }
   continue;
  }
  continue;
 }
 for(const value of [-2147483648,-129,-2,0,2,127,128,255,256,257,2147483647]){
  for(let i=2;i<=8;i++){
   const frame=[...yes,1].with(i,value);
   positives+=check(frame.slice(0,8),frame[8]);
   cells++;
   continue;
  }
  continue;
 }
 assert.deepEqual([cells,positives],[29237,3]);
 console.log(JSON.stringify({cells,positives,badAllows:0,traps:0}));
 return;
});

test("the observed route cases do not qualify for an owner-only operation",()=>{
 // An operation accepting arbitrary consumer code cannot attest confinement.
 // Supply the other factors generously to test each individual veto.
 for(const now of [1,2]){
  for(const confined of [-1,unknown]){
   const raw=[1,now,1,1,1,confined,1,1];
   assert.equal(check(raw,1),0);
   assert.equal(check(raw.with(6,-1),1),0);
   continue;
  }
  continue;
 }
 assert.equal(api.handoffEvidence(...yes.with(2,unknown)),unknown);
 assert.equal(api.handoffEvidence(...yes.with(1,2).with(5,unknown)),-1);
 assert.equal(api.handoffEvidence(...yes.with(2,unknown).with(6,-1)),-1);
 assert.equal(api.handoffExit(...yes.with(1,2),1),-1);
 assert.equal(api.handoffExit(...yes.with(3,-1),1),-1);
 return;
});

test("a synthetic owner completes one fixed comparison with no consumer callback",()=>{
 // The host here supplies the fixture only. No query or caller supplies evidence.
 const arena=Uint8Array.of(165,91);
 let unused=1,effects=0;
 function observe(epoch,sampled){
  const exit=api.handoffExit(1,epoch,sampled,1,1,1,unused,1,1);
  if(exit!==1)return -1;
  unused=-1;
  effects++;
  const same=arena[0]===165&&arena[1]===91;
  arena.fill(0);
  if(!same)return -1;
  return 1;
 }
 assert.equal(observe(1,1),1);
 assert.equal(observe(1,1),-1);
 assert.equal(effects,1);
 assert.deepEqual([...arena],[0,0]);
 return;
});

test("mutations break epoch, owner, confinement, use, binding and enforcement checks",async()=>{
 const controls=[
  ["admittedEpoch != currentEpoch","admittedEpoch == currentEpoch",yes.with(1,2),1],
  ["sampled != 1","sampled == 1",yes.with(2,unknown),1],
  ["present != 1","present == 1",yes.with(3,unknown),1],
  ["sameOwner != 1","sameOwner == 1",yes.with(4,unknown),1],
  ["confined != 1","confined == 1",yes.with(5,unknown),1],
  ["unused != 1","unused == 1",yes.with(6,unknown),1],
  ["boundOperation == 1","boundOperation != 1",yes.with(7,unknown),1],
  ["ambig: { return -1 }","ambig: { return 1 }",yes.with(2,unknown),1],
  ["deny: { return -1 }","deny: { return 1 }",yes.with(6,-1),1],
  ["match independent","match sampled",yes,-1],
 ];
 let caught=0;
 for(const [from,to,frame,grant] of controls){
  assert.equal(source.split(from).length,2);
  const mutant=await compile(source.replace(from,to),file);
  assert.equal(api.handoffExit(...frame,grant),-1);
  assert.equal(mutant.exports.handoffExit(...frame,grant),1,from);
  caught++;
  continue;
 }
 assert.equal(caught,10);
 console.log(JSON.stringify({caught,total:controls.length}));
 return;
});
