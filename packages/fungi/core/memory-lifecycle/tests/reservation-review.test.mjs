import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const name="reservation-review.fungi";
const src=readFileSync(new URL("../src/"+name,import.meta.url),"utf8").replaceAll("\r\n","\n");
const build=await compile(src,name);
const api=build.exports;
const good=[1,0,65536,8,1,1,1];
const values=[-2147483648,-128,-1,0,1,2,2147483647];
function model([v,o,b,s,c,r,p]){
 if(v!==1||o!==0||b!==65536||s!==8)return -1;
 if(![0,1].includes(c)||![1,-128].includes(r)||![1,-128].includes(p))return -1;
 if(c===0||r===-128||p===-128)return -128;
 return 1;
}

test("reservation review emits identical bytes and has no host imports",async()=>{
 const again=await compile(src,name);
 assert.deepEqual(build.wasm,again.wasm);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(build.wasm)),[]);
 console.log("review wasm",sha(build.wasm));
 return;
});

test("M03 local ambiguity has exactly one conversion to signed wire ambiguity",()=>{
 for(const v of values){
  assert.equal(api.reservationLocalWire(v),v===0?-128:v===1?1:-1);
  assert.equal(api.reservationSignal(v),v===-128?-128:v===1?1:-1);
  continue;
 }
 return;
});

test("M03 reference comparison checks exact scope, mixed codes and the independent observation",()=>{
 let cells=0,yes=0;
 const frames=[good.slice(0,4)];
 for(let j=0;j<4;j++){
  for(const n of new Set([...values,good[j]-1,good[j]+1])){
   if(n===good[j])continue;
   frames.push(good.slice(0,4).with(j,n));
   continue;
  }
  continue;
 }
 for(const head of frames){
  for(let i=0;i<values.length**4;i++){
   const [c,r,p,subject]=[0,1,2,3].map(j=>values[Math.floor(i/values.length**j)%values.length]);
   const args=[...head,c,r,p];
   const expected=model(args);
   assert.equal(api.reservationReviewEvidence(...args),expected);
   const exit=api.reservationReviewExit(...args,subject);
   assert.equal(exit,expected===1&&subject===1?1:-1);
   yes+=Number(exit===1);
   cells++;
   continue;
  }
  continue;
 }
 assert.equal(yes,1);
 console.log(JSON.stringify({cells,yes,badAllows:0,traps:0}));
 return;
});

test("M03 corrupt scope, local and signed uncertainty, priority and terminal decisions",async()=>{
 const variants=[
  ["version != 1","version != 2",good,1],
  ["operation != 0","operation != 1",good.with(1,1),1],
  ["bytes != 65536","bytes < 65536",good.with(2,65537),1],
  ["steps != 8","steps > 8",good.with(3,7),1],
  ["0 => return -128","0 => return 1",good.with(4,0),1],
  ["if value == -128","if value == 0",good.with(5,0).with(4,0),1],
  ["if ticket == -1","if ticket == 2",good.with(4,-1).with(6,-128),1],
  ["if slideWire != 1","if slideWire == -1",good.with(5,-128),1],
  ["if lythWire == 1","if lythWire != -1",good.with(6,-128),1],
  ["deny: { return -1 }","deny: { return 1 }",good.with(4,-1),1],
  ["ambig: { return -1 }","ambig: { return 1 }",good.with(4,0),1],
  ["match boundSubject","match 1",good,-1]
 ];
 for(const [a,b,args,subject] of variants){
  const mut=src.replace(a,b);
  assert.notEqual(mut,src);
  const m=(await compile(mut,name)).exports;
  const evidence=model(args);
  const expected=evidence===1&&subject===1?1:-1;
  assert.ok(m.reservationReviewEvidence(...args)!==evidence||m.reservationReviewExit(...args,subject)!==expected,a);
  continue;
 }
 console.log(JSON.stringify({caught:variants.length,total:variants.length}));
 return;
});
