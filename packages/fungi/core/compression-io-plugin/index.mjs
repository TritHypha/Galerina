import {open} from "./pipe.mjs";
import {gates} from "./artifacts.mjs";
import {hash,parse,record} from "./cpu.mjs";
import {createHash} from "node:crypto";
import {runPassiveSlice} from '../compute-pacing/passive-supervisor.mjs';
const g=gates(),mem=gates("memory_envelope");
const denied=()=>{throw Error("DENY");};
const int=x=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;

// One independent compressed frame per record. Callers stage output until completion.
export async function stream(chunks,stage,{codec,direction,maxOutBytes,maxRatio=100,maxChunks=16384,
 parentMem=67108864,childMem=67108864,signal,expectedSha256}){
 const chunk=direction===1?65536:131072;
 if(![codec,direction,maxOutBytes,maxRatio,parentMem,childMem,maxChunks].every(int)||
    !maxChunks||maxChunks>16384||typeof stage!=="function"||signal?.aborted||
    g.admitStreamOpenK3(codec,direction,chunk,maxOutBytes,maxRatio,childMem,parentMem)!==1||
    mem.k3MemEnvelope(childMem,parentMem,chunk,131072,maxChunks,16384,1)!==1||
    (direction===2&&(typeof expectedSha256!=="string"||!/^[0-9a-f]{64}$/.test(expectedSha256))))denied();
 const pipe=open(),sha=createHash("sha256");
 let count=0,emitted=0,peak=0,nativeUs=0;
 async function cpu(operation){return runPassiveSlice('cpu',signal=>{
  if(signal.aborted)denied();
  return operation();
 });}
 async function transform(dir,input,raw,room){
  if(signal?.aborted||room<=0||dir===2&&(raw>room||raw>maxRatio*input.length))denied();
  const h=Buffer.alloc(56);
  [codec,dir,input.length,raw,room,maxRatio].forEach((x,i)=>h.writeUInt32LE(x,4*i));
  (await cpu(()=>hash(input))).copy(h,24);
  const {data,us}=await pipe.call(Buffer.concat([h,input]),40+Math.min(131072,room));
  if(data.length<=40)denied();
  nativeUs+=us;peak=Math.max(peak,Number(data.readBigUInt64LE()));
  const result=data.subarray(40);
  if(peak>childMem||peak<1||!await cpu(()=>hash(result).equals(data.subarray(8,40)))||
    (dir===2&&result.length!==raw)||signal?.aborted)denied();
  return result;
 }
 try{
  for await(const b of chunks){
   if(signal?.aborted||++count>maxChunks||!Buffer.isBuffer(b)||b.buffer instanceof SharedArrayBuffer||
      b.length<1||b.length>chunk)denied();
   const src=Buffer.from(b),left=maxOutBytes-emitted;
   let out;
   if(direction===1){
    const data=await transform(1,src,src.length,left-84);
    const check=await transform(2,data,src.length,src.length);
    if(!await cpu(()=>check.equals(src)))denied();
    out=await cpu(()=>record(codec,src,data));
    await cpu(()=>sha.update(src));
   }else{
    const {payload,raw,digest}=await cpu(()=>parse(codec,src));
    out=await transform(2,payload,raw,left);
    if(!await cpu(()=>hash(out).equals(digest)))denied();
    await cpu(()=>sha.update(out));
   }
   const cancel=Number(!!signal?.aborted);
   if(g.admitStreamChunkK3(emitted,out.length,maxOutBytes,count-1,maxChunks,cancel)!==1||
      mem.k3MemChunk(out.length,emitted,maxOutBytes,count-1,maxChunks,1)!==1||
      mem.k3MemCancel(cancel,cancel)!==1)denied();
   emitted+=out.length;
   await stage(out);
  }
  const sha256=await cpu(()=>sha.digest("hex"));
  if(g.admitStreamFinalizeK3(expectedSha256===undefined||sha256===expectedSha256?1:-1,
    count>0&&!signal?.aborted?1:-1)!==1)denied();
  return {verdict:1,emitted,count,sha256,peakWorkerBytes:peak,nativeUs};
 }catch{denied();}finally{await pipe.close();}
}
