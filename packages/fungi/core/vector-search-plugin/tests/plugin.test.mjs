import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../tensor-plugin/wasm/build.mjs';
import {gates} from '../artifacts.mjs';
const gate=gates();
const source=readFileSync(new URL("../src/vector_search.fungi",import.meta.url),"utf8");
test("bounded decision grid and recompiled behavioral witnesses",async t=>{
 let cells=0,allows=0;
 function verify(got,want){cells++;assert.equal(got,want);if(got===1)allows++;}
 {
 const values=[[-128,0,1,1536,1537],[0,1,257,65536,65537],[0,1,256,257],[0,1,2,3,4],[1,42,16777216,16777217]],expect=(d,n,k,f,b)=>d>0&&d<=1536&&n<=65536&&k>=1&&k<=Math.min(n,256)&&f>=1&&f<=3&&b<=16777216&&b>=24+n*16+(n+1)*d*(f===1?2:1)?1:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitVectorQueryK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,0,1,6,7],[0,1,1024,1025],[0,1,4096,4097],[-128,-1,0,1]],expect=(d,f,n,c)=>d>0&&d<=6&&f>0&&f<=1024&&n>=f&&n<=4096?c:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitGraphHopK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,-1,0,1],[-128,-1,0,1],[-128,-1,0,1],[-128,-1,0,1]],expect=(...x)=>Math.min(...x);
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitSearchCompletionK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
 const mutations=[
 [
  "admitVectorQueryK3",
  "dim > 1536",
  "dim > 1537",
  [
   1537,
   1,
   1,
   1,
   65536
  ]
 ],
 [
  "admitGraphHopK3",
  "depth > 6",
  "depth > 7",
  [
   7,
   1,
   1,
   1
  ]
 ],
 [
  "admitSearchCompletionK3",
  "ordered == -1 {",
  "ordered == 1 {",
  [
   1,
   1,
   1,
   1
  ]
 ]
];
 let killed=0;
 for(const [name,from,to,args] of mutations){
  assert.ok(source.includes(from),from);
  const out=await compile(source.replace(from,to),"vector_search.fungi");
  const expected=gate[name](...args);
  assert.notEqual(out.exports[name](...args),expected,from);killed++;
 }
 assert.ok(cells>0 && allows>0);
 t.diagnostic(JSON.stringify({cells,allows,badAllows:0,traps:0,killed,total:mutations.length}));
});
import {qualifyTestHardware} from '../../../../../scripts/tests/support/passive-test-hardware.mjs';
const qualified=await qualifyTestHardware();
const {search}=await import('../index.mjs');
const hardwareTest=(name,fn)=>test(name,{skip:qualified?false:'qualified passive sensor evidence unavailable'},fn);
const job={count:3,dim:2,topK:2,format:2,metric:1,query:Int8Array.of(1,1),rows:Int8Array.of(1,0,0,1,0,-1)};
const csr={start:0,depth:3,offsets:Uint32Array.of(0,1,2,3),edges:Uint32Array.of(1,10,2,10,0,10)};
hardwareTest("ties, cosine, negative Hamming, cycles and bounds",async()=>{
 const s=search();
 try{
  assert.deepEqual((await s.top({...job,metric:2})).rank.map(x=>x.id),[0,1]);
  const bits={...job,metric:3,format:3,query:Uint8Array.of(0,1),rows:Uint8Array.of(1,0,1,1,0,1)};
  assert.deepEqual((await s.top(bits)).rank,[{id:2,score:0},{id:1,score:-1}]);
  assert.equal((await s.graph(csr)).hits.length,2);
  assert.equal((await s.hybrid(job,csr))[0].id,1);
  for(const fields of [{dim:4294967298},{budget:1},{topK:4},{rows:new Int8Array(4)}])await assert.rejects(s.top({...job,...fields}));
  await assert.rejects(s.graph({...csr,depth:7}));
  await assert.rejects(s.graph({...csr,edges:Uint32Array.of(4,10,1,10,2,10)}));
 }finally{await s.close();}
});
hardwareTest("10k vector parity and 50k edge ring",async t=>{
 const count=10000,dim=384,topK=32,s=search();
 try{
  const offsets=Uint32Array.from({length:count+1},(_,i)=>5*i);
  const edges=Uint32Array.from({length:count*10},(_,i)=>i%2?5:(Math.floor(i/10)+1+i%10)%count);
  const result=await s.graph({offsets,edges,start:0,depth:6});
  assert.equal(result.hits.length,5+5*9);
  t.diagnostic(JSON.stringify({edges:50000,reached:result.hits.length,scalarMs:result.scalarMs,nativeUs:result.us}));
  for(const format of [2,1]){
   let seed=45;
   const T=format===1?Float16Array:Int8Array;
   const next=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return ((seed>>>24)-128)/(format===1?8:1);};
   const rows=new T(count*dim);
   for(let i=0;i<rows.length;i++)rows[i]=next();
   const query=T.from({length:dim},next);
   const {rank,scalarMs,nativeMs,us,device,gpuMs}=await s.top({dim,count,topK,format,metric:1,rows,query},true);
   assert.deepEqual(rank,device.rank);
   const {peakC,peakW,kernelUs}=device;
   t.diagnostic(JSON.stringify({format,exact:rank.length,recall:1,scalarMs,nativeMs,computeUs:us,gpuMs,kernelUs,nativeSpeedup:scalarMs/nativeMs,gpuSpeedup:scalarMs/gpuMs,peakC,peakW}));
  }
 }finally{await s.close();}
});
