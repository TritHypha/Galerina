import {spawn} from "node:child_process";
import {worker} from "./artifacts.mjs";
import {passiveNativeSession} from '../compute-pacing/passive-native-session.mjs';

// One request in flight. Any framing error permanently closes the session.
export function open(){ return passiveNativeSession(openNative); }
function openNative(){
 const {SystemRoot}=process.env;
 const child=spawn(worker(),[],{cwd:SystemRoot,env:{SystemRoot},stdio:["pipe","pipe","pipe"]});
 const exited=new Promise(r=>child.once("close",r));
 let pending,closed=false,id=0;
 function fail(){
  closed=true;
  if(pending){
   clearTimeout(pending.timer);
   pending.out.fill(0);
   pending.reject(Error("worker refusal"));
   pending=null;
  }
  if(!child.killed)child.kill();
 }
 for(const s of [child,child.stdin,child.stdout,child.stderr])s.on("error",fail);
 child.stderr.on("data",fail);
 child.once("close",()=>{if(!closed||pending)fail();});
 child.stdout.on("data",b=>{
  const p=pending;
  if(!p||p.n+b.length>p.out.length){b.fill(0);return fail();}
  b.copy(p.out,p.n);p.n+=b.length;b.fill(0);
  if(p.n<12)return;
  const size=p.out.readUInt32LE(4),us=p.out.readUInt32LE(8);
  if(id!==p.out.readUInt32LE()||size>p.max||size+12<p.n||us>15000000||performance.now()-p.at>15000)return fail();
  if(size+12===p.n){
   clearTimeout(p.timer);pending=null;
   p.resolve({data:p.out.subarray(12,p.n),us});
  }
 });
 return {
  async call(input,max){
   if(closed||pending||!Buffer.isBuffer(input)||input.length>16777216||
    !Number.isSafeInteger(max)||max<0||max>16777216||id>=0xffffffff)throw Error("frame refused");
   const h=Buffer.alloc(8);h.writeUInt32LE(++id);h.writeUInt32LE(input.length,4);
   return new Promise((resolve,reject)=>{
    pending={resolve,reject,n:0,at:performance.now(),max,out:Buffer.alloc(max+12),timer:setTimeout(fail,15000)};
    child.stdin.write(h);child.stdin.write(input);
   });
  },
  async close(){
   if(pending)fail();
   if(!closed){closed=true;child.stdin.end();}
   const t=setTimeout(fail,1500);
   try{await exited;}finally{clearTimeout(t);}
  }
 };
}
