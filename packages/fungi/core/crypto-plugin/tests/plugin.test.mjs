import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../tensor-plugin/wasm/build.mjs';
import {gates} from '../artifacts.mjs';
const gate=gates();
const source=readFileSync(new URL("../src/crypto_gate.fungi",import.meta.url),"utf8");
test("bounded decision grid and recompiled behavioral witnesses",async t=>{
 let cells=0,allows=0;
 function verify(got,want){cells++;assert.equal(got,want);if(got===1)allows++;}
 {
 const values=[[0,1,2,3,4,5,6,7],[-1,0,4194304,4194305],[0,31,32],[0,11,12],[0,15,16,64],[-128,-1,0,1]],expect=(a,n,k,v,t,f)=>a>=1&&a<=6&&n>=0&&n<=4194304&&k===(a<3?0:32)&&v===(a<5?0:12)&&t===(a<3?0:a<5?64:16)?f:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitCryptoOpK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,-1,0,1],[-128,-1,0,1],[-128,-1,0,1],[-128,-1,0,1]],expect=(h,e,p,w)=>h>0&&e>p&&p>=0?w:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitKeyCustodyK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
{
 const values=[[-128,-1,69,70],[104,105,115,116],[-128,-1,0,1],[-128,-1,0,1]],expect=(t,l,a,v)=>t>=0&&t<70&&l>=105&&l<=115&&!a?v:-1;
 function visit(a=[]){
  if(a.length===values.length){
   verify(gate.admitBatchHashGpuK3(...a),a.includes(-128)?0:expect(...a));return;
  }
  for(const v of values[a.length])visit([...a,v]);
 }
 visit();
}
 const mutations=[
 [
  "admitCryptoOpK3",
  "nonceBytes != 12",
  "nonceBytes != 11",
  [
   5,
   1,
   32,
   11,
   16,
   1
  ]
 ],
 [
  "admitKeyCustodyK3",
  "epoch <= previous",
  "epoch < previous",
  [
   1,
   1,
   1,
   1
  ]
 ],
 [
  "admitBatchHashGpuK3",
  "temp >= 70",
  "temp > 70",
  [
   70,
   110,
   0,
   1
  ]
 ]
];
 let killed=0;
 for(const [name,from,to,args] of mutations){
  assert.ok(source.includes(from),from);
  const out=await compile(source.replace(from,to),"crypto_gate.fungi");
  const expected=gate[name](...args);
  assert.notEqual(out.exports[name](...args),expected,from);killed++;
 }
 assert.ok(cells>0 && allows>0);
 t.diagnostic(JSON.stringify({cells,allows,badAllows:0,traps:0,killed,total:mutations.length}));
});
import {reference} from "../cpu.mjs";
import {qualifyTestHardware} from '../../../../../scripts/tests/support/passive-test-hardware.mjs';
const qualified=await qualifyTestHardware();
const {open}=await import('../pipe.mjs');
const {integrity}=await import('../index.mjs');
const hardwareTest=(name,fn)=>test(name,{skip:qualified?false:'qualified passive sensor evidence unavailable'},fn);
import {sensors} from "../../hardware-sensor-plugin/index.mjs";
async function measure(t,fn){
 const probe=sensors();let end=false,peakC=0,peakW=0,samples=0;
 async function read(){
  const s=await probe.read();assert.ok(s.ok);
  peakC=Math.max(peakC,s.tempC);peakW=Math.max(peakW,s.powerW);samples++;
 }
 try{
  await read();
  const loop=(async()=>{while(!end)await read();})().catch(e=>e);
  try{await fn();}finally{end=true;const e=await loop;if(e)throw e;}
  t.diagnostic(JSON.stringify({peakC,peakW,samples}));
 }finally{await probe.close();}
}
const hex=s=>Buffer.from(s,"hex");
hardwareTest("published vectors and corrupt signatures",async()=>{
 const pipe=open();
 const seed=hex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
 const pk=hex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
 const sig=hex("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
 const z=Buffer.alloc,iv=z(12),key=z(32),out=hex("cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919");
 async function kat(op,want,msg,key=z(0),iv=z(0),tag=z(0)){
  const b=Buffer.concat([Buffer.of(op),key,iv,tag,msg]);
  assert.deepEqual(reference(op,msg,key,iv,tag),want);
  assert.deepEqual((await pipe.call(b,want.length)).data,want);
 }
 try{
  await kat(1,hex("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),Buffer.from("abc"));
  await kat(2,hex("af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"),z(0));
  await kat(4,sig,z(0),seed);await kat(3,Buffer.of(1),z(0),pk,z(0),sig);
  sig[0]^=1;await kat(3,Buffer.of(0),z(0),pk,z(0),sig);
  // NIST CAVS 14.0 gcmEncryptExtIV256, first group, count 0.
  await kat(5,hex("bdc1ac884d332457a1d2664f168c76f0"),z(0),
    hex("b52c505a37d78eda5dd34f20c22540ea1b58963cf8e5bf8ffa85f9f2492505b4"),hex("516c33929df5a3284ff463d7"));
  await kat(5,out,z(16),key,iv);await kat(6,z(16),out.subarray(0,16),key,iv,out.subarray(16));
  out[16]^=1;
  await assert.rejects(pipe.call(Buffer.concat([Buffer.of(6),key,iv,out.subarray(16),out.subarray(0,16)]),16));
 }finally{await pipe.close();}
});
hardwareTest("session isolation, disposal and exact lengths",async()=>{
 const api=integrity(),msg=Buffer.from("receipt");
 try{
  const a=await api.seal(msg),b=await api.seal(msg);
  assert.notDeepEqual(a.iv,b.iv);
  assert.deepEqual((await api.unseal(a)).data,msg);
  b.tag[0]^=1;await assert.rejects(api.unseal(b));
  assert.throws(()=>api.unseal({...a,iv:a.iv.subarray(1)}));
  await assert.rejects(api.digest(1,Buffer.alloc(4194305)));
  assert.equal((await api.sign(msg)).data.length,64);
 }finally{await api.close();}
 await assert.rejects(api.sign(msg));
});
hardwareTest("integrity throughput",async t=>measure(t,async()=>{
 const api=integrity(),msg=Buffer.alloc(1048576,37);
 try{
  for(const op of [1,2,4,5]){
   const b=op<3?msg:msg.subarray(0,1024),n=op<3?16:100;
   const run=()=>op<3?api.digest(op,b):op===4?api.sign(b):api.seal(b);
   await run();let us=0,at=performance.now();
   for(let i=0;i<n;i++)us+=(await run()).us;
   const total=performance.now()-at;at=performance.now();
   for(let i=0;i<n;i++){const iv=Buffer.alloc(12);iv.writeUInt32BE(i,8);reference(op,b,Buffer.alloc(32),iv);}
   const cpu=performance.now()-at;
   const rate=ms=>({MBps:b.length*n/ms/1000,ops:n*1000/ms});
   t.diagnostic(JSON.stringify({op,n,reference:rate(cpu),native:rate(us/1000),verified:rate(total),nativeSpeedup:cpu*1000/us,verifiedSpeedup:cpu/total}));
  }
 }finally{await api.close();}
}));
