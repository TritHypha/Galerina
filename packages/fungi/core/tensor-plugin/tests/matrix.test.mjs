import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {admission,prepare,simdReference,verifyMatrix} from "../verify.mjs";
import {reference} from "../cpu.mjs";
import {compile} from "../wasm/build.mjs";
import {decodeNvml} from "../gpu.mjs";
import {decodeDone} from "../matrix.mjs";
import {createTensorSession,runTensor} from "../index.mjs";
import {checkedWorker,digest,matrixId,observerId} from "../artifacts.mjs";

const shape="admitMatrixK3", result="admitMatrixResultK3";
const small=[1,16,32,48,768,1536,512,4,2,1];
const okay=[2,4,18,1,256,256,256,1,1,20000,20000,20];
const lo=-(2**31),hi=2**31-1;
const allow=([t,m,n,k,a,b,c,j,v,g])=>[1,2].includes(t)&&[m,n,k].every(x=>x>=16&&x<=512&&x%16===0)&&
  a===m*k&&b===n*k&&c===m*n&&j>=1&&j<=4&&[1,2].includes(v)&&g===1;
const finish=([v,r,b,p,c,bounded,checked,exact,fresh,d,t,s])=>
  ((v===2&&r===4&&b===18&&p===1)||(v===1&&r===0&&b===0&&p===0))&&
  c>=1&&c<=262144&&bounded===c&&checked===c&&exact===1&&fresh===1&&s>=1&&s<=20&&d>=1&&d<=s*1000&&t>=d&&t<=2000000;

test("tile product and single and pairwise gate bypasses",t=>{
  let cells=0,bad=0,traps=0,wrong=0,yes=0;
  function probe(name,vector){
    cells++;
    const expected=(name===shape?allow:finish)(vector);
    let actual;
    try{actual=admission[name](...vector);}catch{traps++;return;}
    if(actual===1){yes++;if(!expected)bad++;}
    if(![-1,0,1].includes(actual)||(actual===1)!==expected)wrong++;
  }
  const dims=[lo,-1,0,15,16,17,32,256,496,511,512,513,hi];
  for(const t of [lo,0,1,2,3,hi]) for(const m of dims) for(const n of dims) for(const k of dims)
    for(const jobs of [0,1,4,5]) for(const mode of [0,1,2,3])
      probe(shape,[t,m,n,k,m*k|0,k*n|0,m*n|0,jobs,mode,1]);
  const edges=[lo,-1,0,1,2,3,4,5,15,16,17,18,19,20,21,256,512,513,19999,20000,20001,262144,262145,2000000,2000001,hi];
  for(const [name,base] of [[shape,small],[shape,[2,512,512,512,262144,262144,262144,1,1,1]],
    [result,okay],[result,[1,0,0,0,262144,262144,262144,1,1,1,2000000,1]]]){
    for(let i=0;i<base.length;i++)for(const a of edges){
      const row=base.with(i,a);
      probe(name,row);
      for(let j=i+1;j<base.length;j++)for(const b of edges)probe(name,row.with(j,b));
    }
  }
  t.diagnostic(JSON.stringify({cells,yes,bad,traps,wrong}));
  assert.equal(cells,13**3*6*4*4+(2*(45+66)*edges.length**2+44*edges.length));
  assert.ok(yes>0);
  assert.deepEqual([bad,traps,wrong],[0,0,0]);
});

const source=readFileSync(new URL("../src/matrix.fungi",import.meta.url),"utf8");
for(const [gate,from,to,vector] of [
  [shape,"jobs > 4","jobs > 5",small.with(7,5)],
  [shape,"m % 16","m % 8",[1,24,32,48,1152,1536,768,1,2,1]],
  [shape,"countB != k * n","countB != k * m",small.with(5,768)],
  [shape,"exactGrid != 1","exactGrid < 0",small.with(9,0)],
  [result,"rounds != 4","rounds != 3",okay.with(1,3)],
  [result,"randomBits != 18","randomBits != 15",okay.with(2,15)],
  [result,"passed != 1","passed < 0",okay.with(3,0)],
  [result,"compared != count","compared > count",okay.with(6,255)],
  [result,"exact != 1","exact < 0",okay.with(7,0)],
  [result,"fresh != 1","fresh < 0",okay.with(8,0)],
  [result,"allowanceMs * 1000","allowanceMs * 2000",okay.with(11,10)]
])test("matrix mutant "+from,async()=>{
  assert.equal(source.split(from).length,2);
  const wanted=admission[gate](...vector);
  assert.notEqual(wanted,1);
  const compiled=await compile(source.replace(from,to),"matrix.fungi");
  const got=compiled.exports[gate](...vector);
  assert.throws(()=>assert.equal(got,wanted),{name:"AssertionError",actual:1,expected:wanted});
});

function fixture(dtype="i8"){
  const float=dtype==="f16", T=float?Float32Array:Int32Array;
  const data=len=>T.from({length:len},(_,i)=>((i*53%256)-128)/(float?8:1));
  return {op:"matmul",scale:1,dtype,m:16,n:32,k:48,a:data(768),b:data(1536)};
}
test("CPU SIMD check matches scalar for both types, refuses corrupt and out-of-range candidates",()=>{
  for(const dtype of ["i8","f16"])for(const mode of [1,2]){
    const original=fixture(dtype),job=prepare(original,1,mode);
    const out=reference(job);
    original.a.fill(0);
    assert.deepEqual(simdReference(job),out);
    assert.equal(verifyMatrix(job,out).checked,512);
    out[511]++;
    assert.throws(()=>verifyMatrix(job,out),/parity|Freivalds/);
    out[511]=dtype==="i8"?8388609:Infinity;
    assert.throws(()=>verifyMatrix(job,out),/bounds/);
    assert.throws(()=>verifyMatrix(job,out.subarray(0,511)),/length/);
  }
});

test("malformed jobs never start a worker or execute user code",async()=>{
  const s=createTensorSession(), j=fixture();
  let calls=0;
  const evil=new Proxy({backend:"cuda-ptx-tc"},{getOwnPropertyDescriptor(){calls++;}});
  await assert.rejects(runTensor(j,evil));
  for(const bad of [{k:16+2**32},{k:0},{n:17},{m:528},{m:16.5},{dtype:"u8"},{a:j.a.subarray(1)},
     {a:new Int32Array(new SharedArrayBuffer(j.a.byteLength))},{a:new Int32Array(768).fill(128)},
     {a:new Int32Array(new ArrayBuffer(j.a.byteLength,{maxByteLength:j.a.byteLength}))},
     {a:new Proxy(j.a,{get(){calls++;}})},{...fixture("f16"),a:new Float32Array(768).fill(0.1)}])
    await assert.rejects(s.run({...j,...bad}));
  await assert.rejects(s.batch([j,j,j,j,j]));
  await assert.rejects(s.batch([]));
  await assert.rejects(s.batch([j],{verify:"freivalds",rounds:1}));
  await assert.rejects(s.batch([j],{verify:"none"}));
  assert.equal(calls,0);
  await s.close();
  await assert.rejects(s.run(j),/unavailable/);
});

test("strict NVML words, unknown clock flags, matrix identifiers, timing and executable pins",()=>{
  const v=[1,48,90,35000,190000,115000,35,2304,1,0,0];
  const bytes=x=>Buffer.from(new Uint32Array(x).buffer);
  assert.equal(decodeNvml(bytes(v),5).bus,1);
  for(const [i,n] of [[0,256],[1,70],[2,89],[3,115001],[4,0],[5,115001],[6,66],[7,1087],[8,2],[9,1],[10,32],[1,0xffffffff]])
    assert.throws(()=>decodeNvml(bytes(v.with(i,n)),10));
  for(const x of [undefined,Buffer.alloc(0),Buffer.alloc(43),Buffer.alloc(45)]) assert.throws(()=>decodeNvml(x,1));
  assert.throws(()=>decodeNvml(bytes(v),2001));
  assert.equal(decodeDone("DONE 2 1 1 1 1",2,1).transferUs,3);
  for(const bad of ["DONE 1 1 1 1 1","DONE 2 2 1 1 1","DONE 2 1 1 0 1","DONE 2 1 1 20001 1",
    "DONE 2 1 1 1 1999999","DONE 2 1 1 1 1!"])assert.throws(()=>decodeDone(bad,2,1));
  assert.equal(digest(readFileSync(checkedWorker("matrix.exe"))),matrixId);
  assert.equal(digest(readFileSync(checkedWorker("observer.node"))),observerId);
  assert.throws(()=>checkedWorker("../worker.exe"));
});
