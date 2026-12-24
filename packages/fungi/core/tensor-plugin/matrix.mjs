import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {isProxy} from "node:util/types";
import {checkedWorker,matrixId,observerId,matrixGateId,verifierId,loadModule} from "./artifacts.mjs";
import {acquire,childOptions,observe} from "./gpu.mjs";
import {requireRecord} from "./input.mjs";
import {admission,pack,prepare,verifyMatrix} from "./verify.mjs";
import {runPassiveSlice} from '../compute-pacing/passive-supervisor.mjs';

const clock=()=>performance.now();
const deadlineMs=10000;
const governor=loadModule("gpu_governance");
export function decodeDone(header,seq,kind) {
  const m=/^DONE ([1-9]\d{0,2}) ([12]) ([1-9]\d{0,6}) ([1-9]\d{0,6}) ([1-9]\d{0,6})$/.exec(header);
  if(!m || +m[1]!==seq || +m[2]!==kind) throw Error("wrong completion frame");
  const uploadUs=+m[3], dispatchUs=+m[4], readbackUs=+m[5];
  const transferUs=uploadUs+dispatchUs+readbackUs;
  if(transferUs>2000000 || dispatchUs>20000)
    throw Error("CUDA time overrun "+JSON.stringify({seq,kind,uploadUs,dispatchUs,readbackUs}));
  return {uploadUs,dispatchUs,readbackUs,transferUs};
}

class Channel {
  seq=0;
  constructor(){
    const child=this.child=spawn(checkedWorker("matrix.exe"),[],{...childOptions(),stdio:["pipe","pipe","pipe"]});
    this.closed=new Promise(resolve=>child.once("close",(code)=>{
      this.exited=true;
      if(!this.ending || code!==0) this.fail(Error("unexpected CUDA worker exit"));
      resolve();
    }));
    for(const x of [child,child.stdin,child.stdout,child.stderr]) x.on("error",err=>this.fail(err));
    child.stderr.on("data",()=>this.fail(Error("CUDA worker refused")));
    child.stdout.on("data",chunk=>{
      const p=this.pending;
      if(!p || p.used+chunk.length>p.buf.length) return this.fail(Error("unsolicited or excessive reply"));
      chunk.copy(p.buf,p.used);
      p.used+=chunk.length;
      const lf=p.buf.subarray(0,Math.min(p.used,65)).indexOf(10);
      if(lf<0) {
        if(p.used>=65) this.fail(Error("oversized header"));
        return;
      }
      const size=lf+1+p.bytes;
      if(p.used>size) return this.fail(Error("invalid frame length"));
      if(p.used===size) {
        this.pending=null;
        clearTimeout(p.timer);
        p.resolve({head:p.buf.toString("latin1",0,lf),data:p.buf.subarray(lf+1,size)});
      }
    });
  }
  fail(error){
    if(this.error) return;
    this.error=error;
    if(this.pending){
      clearTimeout(this.pending.timer);
      this.pending.reject(error);
      this.pending=null;
    }
    if(!this.exited) this.child.kill();
  }
  async exchange(parts,bytes,deadline){
    if(this.error || this.exited || this.pending || clock()>=deadline) throw this.error??Error("closed or expired");
    const frame=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.fail(Error("CUDA timeout")),Math.max(1,deadline-clock()));
      this.pending={timer,resolve,reject,bytes,used:0,buf:Buffer.alloc(bytes+65)};
      for(const part of parts) this.child.stdin.write(part);
    });
    if(this.error || clock()>=deadline) throw this.error??Error("late frame");
    return frame;
  }
  async stop(){
    if(!this.exited && !this.error && !this.ending){
      this.ending=true;
      this.child.stdin.end(Buffer.alloc(20));
    }
    const timer=setTimeout(()=>this.fail(Error("CUDA shutdown timeout")),2000);
    try{ await this.closed; }finally{clearTimeout(timer);}
    if(this.error) throw this.error;
  }
}

function batchSnapshot(inputs,options) {
  requireRecord(options,["verify"]);
  const mode=options.verify==="full"?1:options.verify==="freivalds"?2:0;
  if(!mode || isProxy(inputs) || !Array.isArray(inputs) || Object.getPrototypeOf(inputs)!==Array.prototype ||
     inputs.length<1 || inputs.length>4 || Reflect.ownKeys(inputs).length!==inputs.length+1)
    throw TypeError("invalid batch");
  return Array.from({length:inputs.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(inputs,i);
    if(!d?.enumerable || !Object.hasOwn(d,"value")) throw TypeError("invalid batch member");
    return prepare(d.value,inputs.length,mode);
  });
}

// Explicit session ownership. No native handle, sample, admission or child
// stream crosses this API. The next request after a fault gets a new process.
export function createTensorSession(){
  let channel=null, active=false, ended=false, idle, lease, closing;
  // Keep the shared GPU slot until close, including idle time. Otherwise
  // sequential sessions could accumulate one native context per caller.
  async function stop(){
    clearTimeout(idle);
    if(closing) return closing;
    const old=channel;
    channel=null;
    closing=(old ? old.stop() : Promise.resolve()).finally(()=>{
      lease?.();
      lease=undefined;
      closing=undefined;
    });
    return closing;
  }
  async function execute(job){
    const {kind,m,n,k,mode,count}=job;
    const start=clock(), deadline=start+deadlineMs;
    let telemetryMs=0,gap=6;
    const samples=[];
    function sample(){
      const t=clock();
      const s=observe();
      telemetryMs+=clock()-t;
      if(channel?.bus!==undefined && channel.bus!==s.bus) throw Error("device changed");
      gap=Math.max(gap,s.gapMs);
      samples.push(s);
      return s;
    }
    try{
      const send=clock();
      let id, before;
      const reply=await runPassiveSlice('gpu', async signal => {
        const cancel=()=>channel.fail(Error('GPU slice cancelled'));
        if(signal.aborted) throw Error('GPU slice cancelled');
        const abort=()=>{ if(channel) cancel(); };
        signal.addEventListener('abort',abort,{once:true});
        try {
          if(channel?.seq===256) {
            const old=channel;
            channel=null;
            await old.stop();
          }
          if(signal.aborted) throw Error('GPU slice cancelled');
          if(!channel){
            const initial=sample();
            channel=new Channel();
            const hello=await channel.exchange([],0,deadline);
            if(hello.head!=="TC1 "+initial.bus+" 75") throw Error("device handshake mismatch");
            channel.bus=initial.bus;
          }
          id=++channel.seq;
          const header=Buffer.alloc(20);
          [id,kind,m,n,k].forEach((x,i)=>header.writeUInt32LE(x,4*i));
          const ready=await channel.exchange([header,...pack(job)],0,deadline);
          if(ready.head!=="READY "+id) throw Error("wrong GPU job");
          before=sample();
          if(signal.aborted) throw Error('GPU slice cancelled');
          return await channel.exchange(["G"],4*count,deadline);
        } catch(error) {
          if(channel) { channel.fail(error); await channel.closed; }
          throw error;
        } finally { signal.removeEventListener('abort',abort); }
      });
      const responseMs=clock()-send;
      sample();
      const times=decodeDone(reply.head,id,kind);
      if(responseMs>2000 || clock()>=deadline) throw Error("host time overrun");
      const out=kind===1?new Float32Array(count):new Int32Array(count);
      new Uint8Array(out.buffer).set(reply.data);
      const t=clock();
      const check=await runPassiveSlice('cpu', signal => {
        if(signal.aborted) throw Error('verification slice cancelled');
        return verifyMatrix(job,out);
      });
      const verificationMs=clock()-t;
      const {rounds,bits,bounded,checked,maxAbsError}=check;
      const fresh=Number(clock()-start<2000);
      if(governor.admitGpuCandidateK3(Number(checked===count && maxAbsError===0),Number(bounded===count),fresh)!==1 ||
        admission.admitMatrixResultK3(mode,rounds,bits,Number(rounds===4),count,bounded,
        checked,Number(maxAbsError===0),fresh,times.dispatchUs,
        times.transferUs,before.sliceMs)!==1) throw Error("completion withheld");
      await delay(gap);
      if(channel.error || clock()-start>=2000) throw channel.error??Error("stale result");
      return {output:out,receipt:{backend:"cuda-ptx-tc",arch:"sm_75",entry:kind===1?"product_f16":"product_s8",
        verify:mode===1?"full":"freivalds",exact:true,sequence:id,m,n,k,dtype:job.dtype,workerId:matrixId,
        observerId,matrixGateId,verifierId,...times,...check,verificationMs,telemetryMs,responseMs,gapMs:gap,
        taskMs:clock()-start,samples,peakTempC:Math.max(...samples.map(s=>s.tempC)),
        peakPowerW:Math.max(...samples.map(s=>s.powerW))}};
    }catch(error){
      if(channel) channel.fail(error);
      await delay(gap);
      throw error;
    }
  }
  async function batch(inputs,options={verify:"full"}){
    if(active || ended || closing) throw Error("session unavailable");
    const begin=clock();
    active=true;
    clearTimeout(idle);
    try {
      const jobs=await runPassiveSlice('cpu',signal=>{
        if(signal.aborted) throw Error('matrix preparation cancelled');
        return batchSnapshot(inputs,options);
      });
      const prepareMs=clock()-begin;
      lease ??= acquire();
      const results=[];
      for(const job of jobs) results.push(await execute(job));
      if(clock()-begin>=2000) throw Error("stale batch");
      const totalMs=clock()-begin;
      for(const item of results) Object.assign(item.receipt,{batch:jobs.length,prepareMs,totalMs});
      idle=setTimeout(()=>{stop().catch(()=>{ended=true;});},10000);
      return results;
    }catch(err){
      if(channel) channel.fail(err);
      await stop().catch(()=>{});
      throw err;
    }finally{ active=false; }
  }
  return Object.freeze({
    batch,
    async run(input,options){return (await batch([input],options))[0];},
    async close(){
      if(active) throw Error("request active");
      ended=true;
      await stop();
    }
  });
}
