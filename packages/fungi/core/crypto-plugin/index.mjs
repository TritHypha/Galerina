import {randomBytes,timingSafeEqual} from "node:crypto";
import {reference} from "./cpu.mjs";
import {open} from "./pipe.mjs";
import {gates} from "./artifacts.mjs";
import {runPassiveSlice} from '../compute-pacing/passive-supervisor.mjs';

const policy=gates(),empty=Buffer.alloc(0);
function check(b,n){
 if(!Buffer.isBuffer(b)||b.length>4194304||b.buffer instanceof SharedArrayBuffer||
    (n!==undefined&&b.length!==n))throw Error("byte shape");
 return b;
}
// No caller-supplied secrets, IVs for encryption, or keys persisted across restarts.
export function integrity(){
 const ed=randomBytes(32),aes=randomBytes(32),pipe=open();
 let previous=0,closed=false;
 async function run(op,msg,key=empty,iv=empty,tag=empty){
  check(msg);
  const width=op===4?64:op===5?16:tag.length;
  const epoch=previous+1;
  if(closed||epoch>2147483647||
     policy.admitCryptoOpK3(op,msg.length,key.length,iv.length,width,1)!==1||
     (op>=4&&policy.admitKeyCustodyK3(op===4?1:2,epoch,previous,1)!==1))throw Error("admission");
  previous=epoch;
  const packet=Buffer.concat([Buffer.of(op),key,iv,tag,msg]);
  let expected;
  try{
   await runPassiveSlice('cpu', signal=>{
    if(signal.aborted)throw Error('passive reference cancelled');
    expected=reference(op,msg,key,iv,tag);
   });
   const {data,us}=await pipe.call(packet,expected.length);
   if(closed||data.length!==expected.length||!timingSafeEqual(data,expected)){
    data.fill(0);throw Error("receipt");
   }
   return {data,us};
  }finally{expected?.fill(0);packet.fill(0);}
 }
 return {
  digest(op,msg){if(op!==1&&op!==2)throw Error("hash");return run(op,msg);},
  async verify(key,msg,sig){return (await run(3,msg,check(key,32),empty,check(sig,64))).data[0]===1;},
  sign(msg){return run(4,msg,ed);},
  async seal(msg){
   const iv=Buffer.alloc(12);iv.writeUInt32BE(previous+1,8);
   const {data,us}=await run(5,msg,aes,iv);
   return {iv,ciphertext:data.subarray(0,-16),tag:data.subarray(-16),us};
  },
  unseal({iv,ciphertext,tag}){return run(6,ciphertext,aes,check(iv,12),check(tag,16));},
  async close(){closed=true;ed.fill(0);aes.fill(0);await pipe.close();}
 };
}
