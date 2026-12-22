// Pure diagnostic evidence. No host grants and no actual stores.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const read = name => readFileSync(new URL("../"+name,import.meta.url));
const body = read("src/typed-boundary-review.fungi").toString("utf8").replaceAll("\r\n","\n");
const build = () => compile(body,"typed-boundary-review.fungi");
const first = await build();
const probe = first.exports;
const old = new WebAssembly.Instance(new WebAssembly.Module(read("wasm/k3_widths.wasm"))).exports;
const trits = [-1,0,1];

function all(...values){
 if(values.includes(-1))return -1;
 if(values.every(v=>v===1))return 1;
 return 0;
}
function one(row){
 const n=row.filter(v=>v===1).length;
 if(n>1)return -1;
 if(row.includes(0))return 0;
 if(n===1)return 1;
 return -1;
}
function fits(w,v){
 if(![8,16,32].includes(w))return 0;
 if(BigInt.asIntN(w,BigInt(v))===BigInt(v))return 1;
 return -1;
}
function type(tag){
 if(tag===10)return 1;
 if(tag===20)return -1;
 return 0;
}
test("strict pure rebuild, byte identical, no imported effects",async()=>{
 const second=await build();
 assert.deepEqual(second.wasm,first.wasm);
 assert.deepEqual(second.wat,first.wat);
 console.log("review wasm",sha(first.wasm));
});
test("declared signed type controls the entire 16-bit domain and both sides of each boundary",()=>{
 let count=0;
 const values=[-2147483648,-32769,32768,2147483647];
 for(let i=-32768;i<=32767;i+=1)values.push(i);
 for(const v of values){
  for(const w of [8,16,32,0]){
   assert.equal(probe.reviewStore(10,w,v,32,-2147483648,2147483647,1),fits(w,v));
   const ok=all(fits(w,v),fits(w,-v));
   assert.equal(probe.reviewNegate(10,w,v,1),ok);
   count+=2;
  }
 }
 console.log("signed comparisons",count);
});
test("synthetic witness, source width, declared range, destination and evidence are independent",()=>{
 let count=0;
 for(const tag of [10,20,0])for(const from of [8,16,32,0])for(const to of [8,16,32,0])
 for(const [lo,hi] of [[-128,127],[-129,128],[1,-1],[0,0],[-32768,32767]])
 for(const value of [-32769,-32768,-129,-128,-1,0,1,127,128,32767,32768])for(const fresh of trits){
  const expected=all(type(tag),fits(from,value),fits(to,lo),fits(to,hi),fits(to,value),lo<=value&&value<=hi?1:-1,fresh);
  assert.equal(probe.reviewStore(tag,from,value,to,lo,hi,fresh),expected);
  count++;
 }
 for(const v of trits){
  assert.equal(old.k3wReadInt(v),0);
  assert.equal(probe.reviewStore(10,8,v,8,-1,1,1),1);
  assert.equal(probe.reviewStore(20,8,v,8,-1,1,1),-1);
 }
 assert.equal(probe.reviewNegate(10,64,-2147483648,1),0);
 assert.equal(old.k3wNegMin64(-2147483648,0,1),-1);
 console.log("typed stores",count);
});
test("one to six decisions, every legal row, malformed framing and inactive slots",()=>{
 let count=0;
 for(let n=1;n<=6;n++){
  for(let i=0;i<3**n;i++){
   const row=Array.from({length:n},(_,k)=>Math.floor(i/3**k)%3-1);
   const pad=Array(6-n).fill(-1);
   assert.equal(probe.reviewOne(n,...row,...pad),one(row));
   count++;
  }
 }
 for(const size of [0,7])assert.equal(probe.reviewOne(size,1,-1,-1,-1,-1,-1),-1);
 for(let i=0;i<6;i++){
  const row=Array(6).fill(-1);
  row[i]=-128;
  assert.equal(probe.reviewOne(6,...row),-1);
  row[i]=1;
  assert.equal(probe.reviewOne(i,...row),-1);
 }
 console.log("legal rows",count);
});
test("derived operators on every trit pair and the independent exit for implication",()=>{
 for(const a of trits)for(const b of trits){
  const xor=a===b?-1:1;
  const known=a!==0 && b!==0;
  assert.equal(old.k3wXor(a,b),known?xor:0);
  assert.equal(old.k3wXnor(a,b),known?-xor:0);
  for(const complete of [0,1])for(const independent of trits){
   const gated=old.k3wImpliesGated(a,b,complete);
   const expected=known && (a===-1||b===1) && complete===1 && independent===1;
   assert.equal(probe.reviewExit(gated,complete,independent),expected?1:-1);
  }
 }
 for(const a of [-128,-1,0,1,2])for(const b of [-128,-1,0,1,2])for(const c of [-128,-1,0,1,2]){
  assert.equal(probe.reviewExit(a,b,c),a===1&&b===1&&c===1?1:-1);
 }
});
