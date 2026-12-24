import {open} from "./pipe.mjs";
import {gates} from "./artifacts.mjs";
import {createTensorSession} from "../tensor-plugin/index.mjs";
import {scalar,walkSteps,sortScores} from "./cpu.mjs";
import {isProxy} from "node:util/types";
import {setImmediate as yieldHost} from 'node:timers/promises';
import {runPassiveSlice} from '../compute-pacing/passive-supervisor.mjs';

const g=gates(),i32=x=>Number.isSafeInteger(x)&&x>=0&&x<=2147483647;
async function scalarPassive(job){
 const rowsPerSlice=Math.max(1,Math.floor(32768/job.dim));
 let best=[];
 for(let start=0;start<job.count;start+=rowsPerSlice){
  const count=Math.min(rowsPerSlice,job.count-start);
  const local=await runPassiveSlice('cpu',()=>scalar({...job,count,topK:Math.min(job.topK,count),
   rows:job.rows.subarray(start*job.dim,(start+count)*job.dim)}));
  best=best.concat(local.map(({id,score})=>({id:id+start,score}))).sort(sortScores).slice(0,job.topK);
  await yieldHost();
 }
 return best;
}
async function walkPassive(job){
 const steps=walkSteps(job,g.admitGraphHopK3);
 for(;;){
  const step=await runPassiveSlice('cpu',()=>steps.next());
  if(step.done)return step.value;
  await yieldHost();
 }
}
function copy(a,T,size){
 if(isProxy(a)||!(a instanceof T)||Object.getPrototypeOf(a)!==T.prototype||
    a.buffer instanceof SharedArrayBuffer||a.buffer.resizable||a.length!==size)throw Error("storage");
 const snapshot=new T(a);
 if(snapshot.length!==size)throw Error("length");
 return snapshot;
}
function packet(h,...views){
 return Buffer.concat([new Uint32Array(h),...views].map(x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength)));
}
function release(got,ref,n){
 const flag=x=>x?1:-1;
 const ids=new Set(got.map(x=>x.id));
 if(g.admitSearchCompletionK3(flag(ids.size===got.length&&got.every(x=>i32(x.id)&&x.id<n)),
  flag(got.every(x=>Number.isFinite(x.score))),flag(got.every((x,i)=>!i||sortScores(got[i-1],x)<=0)),
  flag(got.length===ref.length&&got.every((x,i)=>x.id===ref[i].id&&Math.abs(x.score-ref[i].score)<=1e-12)))!==1)
  throw Error("ranking withheld");
 return got;
}
async function matrix({format,dim,count,topK,query,rows,metric},ref){
 if(format===3||metric!==1||dim%16||dim>512)throw Error("tensor shape");
 const T=format===1?Float32Array:Int32Array,b=new T(dim*16),rank=[];
 for(let j=0;j<dim;j++)b[j*16]=query[j];
 let peakC=0,peakW=0,kernelUs=0;
 const session=createTensorSession();
 try{
  for(let i=0;i<count;i+=512){
   const end=Math.min(i+512,count),m=Math.ceil((end-i)/16)*16,a=new T(m*dim);
   a.set(rows.subarray(i*dim,end*dim));
   const {output,receipt:r}=await session.run({op:"matmul",dtype:format===1?"f16":"i8",m,n:16,k:dim,a,b,scale:1});
   if(!r.exact||r.verify!=="full"||r.backend!=="cuda-ptx-tc")throw Error("GPU receipt");
   peakC=Math.max(peakC,r.peakTempC);peakW=Math.max(peakW,r.peakPowerW);kernelUs+=r.dispatchUs;
   for(let id=i;id<end;id++)rank.push({id,score:output[(id-i)*16]});
  }
 }finally{await session.close();}
 return {rank:release(rank.sort(sortScores).slice(0,topK),ref,count),peakC,peakW,kernelUs};
}
export function search(){
 const pipe=open();
 async function top({dim,count,topK,format,metric,query,rows,budget=16777216},gpu=false){
  if(![dim,count,topK,format,budget,metric].every(i32)||
    g.admitVectorQueryK3(dim,count,topK,format,budget)!==1||
    ![1,2,3].includes(metric)||(format===3)!==(metric===3)||typeof gpu!=="boolean")throw Error("shape");
  const T=[null,Float16Array,Int8Array,Uint8Array][format];
  ({query,rows}=await runPassiveSlice('cpu',signal=>{
   if(signal.aborted)throw Error('vector preparation cancelled');
   const q=copy(query,T,dim),r=copy(rows,T,dim*count);
   if(format!==2)for(const a of [r,q])for(const x of a){
    if(format===3?x>1:!Number.isInteger(x*8)||x*8< -128||x*8>127)throw Error("lane");
   }
   return {query:q,rows:r};
  }));
  const job={dim,count,topK,format,metric,query,rows};
  const at=performance.now(),ref=await scalarPassive(job),scalarMs=performance.now()-at;
  const start=performance.now();
  const {data,us}=await pipe.call(packet([1,count,dim,topK,format,metric],query,rows),topK*12);
  if(data.length!==topK*12)throw Error("rank size");
  const rank=release(ref.map((_,i)=>({id:data.readUInt32LE(i*12),score:data.readDoubleLE(i*12+4)})),ref,count);
  const nativeMs=performance.now()-start;
  if(!gpu)return {rank,scalarMs,nativeMs,us};
  const begin=performance.now(),device=await matrix(job,ref);
  return {rank,scalarMs,nativeMs,us,device,gpuMs:performance.now()-begin};
 }
 async function graph({start,depth,offsets,edges}){
  const n=offsets.length-1,e=edges.length/2;
  if(![n,e,start,depth].every(i32)||n>65536||e>250000||start>=n||
    g.admitGraphHopK3(depth,1,1,1)!==1)throw Error("bounds");
  offsets=copy(offsets,Uint32Array,n+1);edges=copy(edges,Uint32Array,2*e);
  if(offsets[0]||offsets[n]!==e)throw Error("offsets");
  const at=performance.now(),hits=await walkPassive({start,depth,offsets,edges}),scalarMs=performance.now()-at;
  const {data,us}=await pipe.call(packet([2,n,e,start,depth,1],offsets,edges),hits.length*12);
  if(data.length!==12*hits.length||hits.some(({id,hop,weight},i)=>id!==data.readUInt32LE(12*i)||
   hop!==data.readUInt32LE(12*i+4)||weight!==data.readUInt32LE(12*i+8)))throw Error("traversal withheld");
  return {hits,scalarMs,us};
 }
 async function hybrid(v,h){
  if(v.count!==h.offsets.length-1)throw Error("domain");
  const {rank}=await top(v),{hits}=await graph(h);
  const boost=new Map(hits.map(x=>[x.id,x.weight/(1000*x.hop)]));
  return rank.map(x=>({id:x.id,score:x.score+(boost.get(x.id)??0)})).sort(sortScores);
 }
 return {top,graph,hybrid,close:pipe.close};
}
