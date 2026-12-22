// Independent calculations here test Galerina. Nothing here issues a grant.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const file="checked-wire.fungi";
const source=readFileSync(new URL("../src/"+file,import.meta.url),"utf8").replaceAll("\r\n","\n");
const build=await compile(source,file);
const g=build.exports;
const u=-128;
const wire=[-1,u,1];
const other=[-2147483648,-129,-2,0,2,127,128,255,256,257,2147483647];
const all=[...wire,...other];
const pinned=readFileSync(new URL("../wasm/k3_derived_ops.wasm",import.meta.url));
assert.equal(sha(pinned),"f1ebaa10935482c218f49240695a48a2da5d3665b8ec2f68ddefa2229d30e801");
const old=new WebAssembly.Instance(new WebAssembly.Module(pinned)).exports;
const inner=v=>v===u?0:v;
const signed=v=>v===0?u:v;
const decision=b=>b?1:-1;

function reference(op,a,b,complete){
 if(![1,2,3].includes(op)||![a,b,complete].every(x=>wire.includes(x)))return -1;
 if(complete===-1)return -1;
 if(op===3&&a===1&&b===-1)return -1;
 if(a===u||b===u)return u;
 if(op===1&&a===b)return -1;
 if(op===2&&a!==b)return -1;
 return complete;
}
function exactly(row){
 const count=row.filter(x=>x===1).length;
 if(count>=2)return -1;
 if(row.includes(u))return u;
 return decision(count===1);
}
function run(row,api=g){
 let state=10;
 for(let i=0;i<row.length;i++){
  state=api.oneStep(state,row[i],i,row.length);
  continue;
 }
 return api.oneFinish(state,row.length,row.length);
}

test("strict pure source compiles twice to identical bytes",async t=>{
 const next=await compile(source,file);
 assert.deepEqual(next.wat,build.wat);
 assert.deepEqual(next.wasm,build.wasm);
 t.diagnostic("checked wire "+sha(build.wasm));
 return;
});

test("raw zero and malformed integers cannot become canonical evidence",t=>{
 let cells=0;
 for(const x of all){
  assert.equal(g.wireShape(x),decision(wire.includes(x)));
  for(const grant of all)for(const effect of all){
   assert.equal(g.wireExit(x,grant,effect),decision(x===1&&grant===1&&effect===1));
   cells++;
   continue;
  }
  continue;
 }
 t.diagnostic(JSON.stringify({exitCells:cells,badAllows:0,traps:0}));
 return;
});

test("binary evidence agrees with the pinned lattice only after completeness checks",t=>{
 let cells=0,pass=0,compared=0;
 for(const op of [-1,0,1,2,3,4,2147483647])for(const a of all)for(const b of all)for(const complete of all){
  const value=g.wirePair(op,a,b,complete);
  assert.equal(value,reference(op,a,b,complete),[op,a,b,complete].join(" "));
  cells++;
  pass+=Number(value===1);
  if(!wire.includes(a)||!wire.includes(b)||complete!==1||![1,2,3].includes(op))continue;
  const call=[old.k3Xor,old.k3Iff,old.k3ImpliesRequiringEvidence][op-1];
  assert.equal(value,signed(call(inner(a),inner(b),1)));
  compared++;
  continue;
 }
 assert.equal(compared,27);
 assert.equal(pass,7);
 for(const [a,b] of [[-1,u],[u,1]]){
  assert.equal(old.k3Implies(inner(a),inner(b)),1);
  assert.equal(g.wirePair(3,a,b,1),u);
  assert.equal(g.wireExit(g.wirePair(3,a,b,1),1,1),-1);
  continue;
 }
 t.diagnostic(JSON.stringify({pairCells:cells,pass,compared,badAllows:0,traps:0}));
 return;
});

test("exactly one covers every vector up to nine lanes and both ends of a 4096-lane frame",t=>{
 let rows=0,pass=0;
 for(let size=1;size<=9;size++){
  for(let n=0;n<3**size;n++){
   const row=Array.from({length:size},(_,j)=>wire[Math.floor(n/3**j)%3]);
   const value=run(row);
   assert.equal(value,exactly(row));
   pass+=Number(value===1);
   rows++;
   continue;
  }
  continue;
 }
 assert.deepEqual([rows,pass],[29523,45]);
 for(const size of [31,32,33,63,64,65,255,256,257,4095,4096]){
  const row=Array(size).fill(-1);
  assert.equal(run(row),-1);
  row[0]=1;
  assert.equal(run(row),1);
  row[size-1]=u;
  assert.equal(run(row),u);
  row[size-1]=1;
  assert.equal(run(row),-1);
  row[0]=u;
  row[1]=1;
  assert.equal(run(row),-1);
  row[0]=-1;
  row[1]=-1;
  assert.equal(run(row),1);
  continue;
 }
 assert.equal(run([1,1,u]),-1);
 assert.equal(run([]),-1);
 assert.equal(run(Array(4097).fill(-1).with(0,1)),-1);
 t.diagnostic(JSON.stringify({rows,pass,badAllows:0,traps:0}));
 return;
});

test("invalid state, counts and bytes cannot be repaired by later input",()=>{
 for(const x of other){
  assert.equal(run([x,1]),-1);
  assert.equal(run([1,x]),-1);
  assert.equal(g.oneStep(10,x,0,2),-1);
  continue;
 }
 for(const input of [[10,1,-1,1],[10,1,1,1],[10,1,0,0],[10,1,0,4097],[11,-1,0,2],[99,1,1,2]]){
  assert.equal(g.oneStep(...input),-1);
  continue;
 }
 for(const input of [[11,0,1],[11,2,1],[11,1,2],[11,0,0],[11,4097,4097],[42,1,1]]){
  assert.equal(g.oneFinish(...input),-1);
  continue;
 }
 return;
});

test("digital collisions refuse and photonic ambiguity stays UNKNOWN",t=>{
 let cells=0,pass=0;
 for(const p of all)for(const n of all)for(const live of all){
  const bits=[0,1].includes(p)&&[0,1].includes(n);
  assert.equal(g.laneShape(p,n,live),decision(bits&&((live===1&&p+n<=1)||(live===0&&p+n===0))));
  const decoded=p===1&&n===0?1:p===0&&n===0?u:-1;
  assert.equal(g.laneValue(p,n),decoded);
  continue;
 }
 const signals=[-128,-1,0,1,2];
 for(const p of signals)for(const n of signals)for(const encoding of signals)for(const valid of signals)
 for(const fresh of signals)for(const profile of signals){
  const facts=[encoding,valid,fresh,profile];
  const value=g.lightEvidence(p,n,...facts);
  const expected=()=>{
   if(facts.includes(-1))return -1;
   if(!facts.every(x=>x===1))return u;
   if(p===1&&n===0)return 1;
   if(p===0&&n===1)return -1;
   return u;
  };
  assert.equal(value,expected());
  assert.equal(g.wireExit(value,u,u),-1);
  pass+=Number(value===1);
  cells++;
  continue;
 }
 assert.equal(pass,1);
 t.diagnostic(JSON.stringify({lightCells:cells,pass,badAllows:0,traps:0,hardware:"UNKNOWN"}));
 return;
});

test("a cursor is valid only at the declared length and next position",()=>{
 const initial=g.oneStep(10,1,0,3);
 const next=g.oneStep(initial,-1,1,3);
 const final=g.oneStep(next,-1,2,3);
 assert.equal(g.oneFinish(final,3,3),1);
 for(const [cursor,index,size] of [
  [initial,1,2],[initial,1,4],[initial,2,3],[initial,0,3],[next,1,3],
  [initial+1,1,3],[initial+3,1,3],[initial+4,1,3],[final,3,3],
  [-2147483648,1,3],[2147483647,1,3],[10,0,2147483647],[10,0,-2147483648]
 ]){
  const refused=g.oneStep(cursor,-1,index,size);
  assert.equal(refused,-1);
  assert.equal(g.oneStep(refused,1,2,3),-1);
  assert.equal(g.oneFinish(refused,3,3),-1);
  continue;
 }
 for(const frame of [
  [initial,1,1],[initial,3,3],[next,2,2],[next,3,3],[final,2,3],[final,4,3],
  [final,4,4],[final+4,3,3],[-2147483648,3,3],[2147483647,3,3],[131102,1,1]
 ]){
  assert.equal(g.oneFinish(...frame),-1);
  continue;
 }
 assert.equal(g.oneEncode(536936432,14),536936462);
 for(const args of [[131071,11],[536936433,11],[2147483647,11],[131072,9],[131072,15]]){
  assert.equal(g.oneEncode(...args),-1);
  continue;
 }
 return;
});

test("changed decisions are detected in executable variants",async t=>{
 const probes=[
  ["if value == -128 { return 1 }","if value == 0 { return 1 }",a=>a.wireShape(0),-1,1],
  ["if entitlement != 1","if entitlement == -1",a=>a.wireExit(1,u,1),-1,1],
  ["if effect != 1","if effect == -1",a=>a.wireExit(1,1,u),-1,1],
  ["if a == -128 || b == -128","if a == -128 && b == -128",a=>a.wirePair(3,-1,u,1),u,1],
  ["if complete == -1","if complete == -128",a=>a.wirePair(2,1,1,u),u,-1],
  ["if a == b","if a != b",a=>a.wirePair(1,-1,-1,1),-1,1],
  ["if a != b","if a == b",a=>a.wirePair(2,-1,1,1),-1,1],
  ["12 => return 12","12 => return 11",a=>run([1,1,u],a),-1,1],
  ["14 => return Verdict.Unknown","14 => return Verdict.Allow",a=>run([1,u],a),u,1],
  ["if processed != size","if processed > size",a=>a.oneFinish(a.oneStep(10,1,0,1),0,1),-1,1],
  ["if index >= size","if index > size",a=>a.oneStep(131099,-1,1,1),-1,131115],
  ["if positive == 1 && negative == 1","if positive == 1 && negative == 0",a=>a.laneValue(1,1),-1,1],
  ["if positive != 0 || negative != 0","if positive != 0 && negative != 0",a=>a.laneShape(1,0,0),-1,1],
  ["if fresh != 1 || profile != 1","if fresh != 1 && profile != 1",a=>a.lightEvidence(1,0,1,1,u,1),u,1],
  ["if encoding != 1 || valid != 1","if encoding != 1 && valid != 1",a=>a.lightEvidence(1,0,u,1,1,1),u,1],
  ["if positive == 1 && negative == 0","if positive == 1 || negative == 0",a=>a.lightEvidence(1,1,1,1,1,1),u,1]
 ];
 let killed=0;
 for(const [from,to,probe,wanted,wrong] of probes){
  assert.equal(source.split(from).length,2,from);
  const mutant=await compile(source.replace(from,to),file);
  assert.notEqual(sha(mutant.wasm),sha(build.wasm),from);
  assert.equal(probe(g),wanted,from);
  assert.equal(probe(mutant.exports),wrong,from);
  assert.notEqual(wanted,wrong,from);
  killed++;
  continue;
 }
 assert.equal(killed,16);
 t.diagnostic(JSON.stringify({killed,compiled:probes.length}));
 return;
});
