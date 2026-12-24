import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../tensor-plugin/wasm/build.mjs';
import {gates} from '../artifacts.mjs';
const gate=gates();
const source=readFileSync(new URL("../src/compression_io.fungi",import.meta.url),"utf8");
test("bounded decision grid and recompiled behavioral witnesses",async t=>{
 let cells=0,allows=0;
 function verify(got,want){cells++;assert.equal(got,want);if(got===1)allows++;}
 {
 const values=[[-128,0,1,2,3],[0,1,2,3],[0,1,131072,131073],[0,1,1073741824,1073741825],[0,1,100,101],[1,67108864,67108865],[1,67108864]],expect=(c,d,z,o,r,m,p)=>c>0&&c<=2&&d>0&&d<=2&&z>0&&z<=131072&&o>0&&o<=1073741824&&r>0&&r<=100&&m>=67108864&&m<=p?1:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitStreamOpenK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,-1,0,1,2147483647],[0,1,2,2147483647],[1,2,1073741824],[0,1,2],[1,2],[-128,-1,0,1]],expect=(e,z,b,a,m,c)=>e>=0&&z>0&&e+z<=b&&a<m&&!c?1:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitStreamChunkK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,-1,0,1],[-128,-1,0,1]],expect=(x,y)=>Math.min(x,y);
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitStreamFinalizeK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
 const mutations=[
 [
  "admitStreamOpenK3",
  "maxRatio > 100",
  "maxRatio > 101",
  [
   1,
   2,
   1,
   1,
   101,
   67108864,
   67108864
  ]
 ],
 [
  "admitStreamChunkK3",
  "chunkOut > ceiling",
  "chunkOut >= ceiling",
  [
   0,
   1,
   1,
   0,
   1,
   0
  ]
 ],
 [
  "admitStreamFinalizeK3",
  "checksum == -1 {",
  "checksum == 1 {",
  [
   1,
   1
  ]
 ]
];
 let killed=0;
 for(const [name,from,to,args] of mutations){
  assert.ok(source.includes(from),from);
  const out=await compile(source.replace(from,to),"compression_io.fungi");
  const expected=gate[name](...args);
  assert.notEqual(out.exports[name](...args),expected,from);killed++;
 }
 assert.ok(cells>0 && allows>0);
 t.diagnostic(JSON.stringify({cells,allows,badAllows:0,traps:0,killed,total:mutations.length}));
});
import {qualifyTestHardware} from '../../../../../scripts/tests/support/passive-test-hardware.mjs';
const qualified=await qualifyTestHardware();
const {stream}=await import('../index.mjs');
const hardwareTest=(name,fn)=>test(name,{skip:qualified?false:'qualified passive sensor evidence unavailable'},fn);
import {gzipSync,gunzipSync,zstdCompressSync} from "node:zlib";
import {record,hash} from "../cpu.mjs";

hardwareTest("truncation, checksum, header, budget, end, abort and bomb",async()=>{
 const src=Buffer.from("an independent test record");
 for(const codec of [1,2]){
  const opt={codec,direction:1,maxOutBytes:2048},items=[];
  const receipt=await stream([src],b=>items.push(b),opt);
  const read={...opt,direction:2,expectedSha256:receipt.sha256};
  const [good]=items;
  const bad=i=>{const c=Buffer.from(good);c[i]^=127;return c;};
  const no=()=>assert.fail("staged bad bytes");
  for(const item of [bad(8),bad(12),bad(16),bad(48),bad(80),bad(good.length-1),good.subarray(0,-1)]){
   let called=false;
   await assert.rejects(stream([item],()=>{called=true;},read),/DENY/);assert.ok(!called);
  }
  await assert.rejects(stream([good],no,{...read,maxOutBytes:1}),/DENY/);
  await assert.rejects(stream([good],()=>{},{...read,expectedSha256:"0".repeat(64)}),/DENY/);
  const controller=new AbortController();
  let writes=0;
  await assert.rejects(stream([src,src],()=>{writes++;controller.abort();},{...opt,signal:controller.signal}),/DENY/);
  assert.equal(writes,1);
  await assert.rejects(stream([src],no,{...opt,maxRatio:101}),/DENY/);
  await assert.rejects(stream([src],no,{...opt,childMem:67108865}),/DENY/);
 }
 const raw=Buffer.alloc(65536),packed=zstdCompressSync(raw);
 assert.ok(raw.length/packed.length>=1000);
 let emitted=0;
 await assert.rejects(stream([record(2,raw,packed)],b=>{emitted+=b.length;},
  {codec:2,direction:2,maxOutBytes:65536,expectedSha256:hash(raw).toString("hex")}),/DENY/);
 assert.equal(emitted,0);
});
hardwareTest("32 MiB deterministic transcript with per-frame gzip baseline",async t=>{
 const log=Buffer.alloc(32*1048576),template=Buffer.from("sample 00000 event observed worker 0 reading ready bytes recorded\n");
 let state=49;
 for(let i=0;i+template.length<=log.length;i+=template.length){
  template.copy(log,i);state=(Math.imul(1664525,state)+1013904223)>>>0;
  log.write(state.toString(16).padStart(8,"0"),i+6);
 }
 const chunks=Array.from({length:512},(_,i)=>log.subarray(65536*i,65536*(i+1)));
 const mark=performance.now(),z=chunks.map(b=>gzipSync(b)),middle=performance.now();
 for(let j=0;j<512;j++)assert.ok(gunzipSync(z[j]).equals(chunks[j]));
 const gzEncode=middle-mark,gzDecode=performance.now()-middle;
 const rate=ms=>log.length/(1000*ms);
 t.diagnostic(JSON.stringify({gzipEncodeMBps:rate(gzEncode),gzipDecodeMBps:rate(gzDecode),gzipRatio:log.length/z.reduce((s,b)=>s+b.length,0)}));
 for(const codec of [1,2]){
  const staging=[];
  const start=performance.now();
  const a=await stream(chunks,b=>staging.push(b),{codec,direction:1,maxOutBytes:2*log.length});
  const encode=performance.now()-start;
  assert.equal(a.sha256,hash(log).toString("hex"));
  let index=0;
  const at=performance.now();
  const d=await stream(staging,b=>assert.ok(b.equals(chunks[index++])),{codec,direction:2,maxOutBytes:log.length,expectedSha256:a.sha256});
  const decode=performance.now()-at;
  assert.equal(d.emitted,log.length);assert.equal(index,512);
  const peak=Math.max(a.peakWorkerBytes,d.peakWorkerBytes);
  assert.ok(peak<=67108864);
  t.diagnostic(JSON.stringify({codec,ratio:log.length/a.emitted,encodeMBps:rate(encode),decodeMBps:rate(decode),encodeSpeedup:gzEncode/encode,decodeSpeedup:gzDecode/decode,peakWorkerBytes:peak,hostPeakKiB:process.resourceUsage().maxRSS}));
 }
});
