// Verification-only simulation. The production host has no worker dispatch.
// Tests replace the simulated transport before importing this isolated copy.
export function withSimulatedDispatch(source) {
 const marker='  // No qualified production memory backend is available. Verification workers\n  // cannot release a production reservation. Keep the ticket unissued.\n  return refuse("PLATFORM","PENDING");';
 const dispatch=`  const fd=openWorker(path);
  if(fd<0)return refuse("PLATFORM","PENDING");
  const quote=[...args,randomBytes(16).toString("hex")].map(String);
  if(!fresh()||!transition(id,1,2,1)){
   closeSync(fd);
   if(stopped)return storageRefusal();
   if(held)return pending(refusal);
   return refuse("WITHHELD","HELD");
  }
  tickets.delete(ticket);
  if(!fresh()){
   closeSync(fd);
   return quarantine(id,2,"STALE");
  }
  const checked=beforeDispatch();
  if(checked!==1||!withinWindow()){
   closeSync(fd);
   return quarantine(id,2,"STALE",checked===1?0:checked);
  }
  // Execute the exact descriptor checked above. No input stream, payload,
  // inherited environment or caller-provided command. No signal recovery.
  const result=spawnSync("/proc/self/fd/3",quote,{env:{},stdio:["ignore","pipe","pipe",fd],
   timeout:5000,killSignal:"SIGKILL",maxBuffer:512,encoding:"utf8"});
  closeSync(fd);
  if(result.error||result.status!==0||result.signal||result.stderr!=="")return quarantine(id,2,"WORKER");
  const key=quote.join(" ");
  if(result.stdout!=="BACKED "+key+"\\nCLEANED "+key+"\\n")return quarantine(id,2,"RECEIPT");
  if(!fresh()||!transition(id,2,3,1))return quarantine(id,2,"STALE");
  if(gate.ownerRefundExit(3,1,0,1,1,1,1)!==1||!transition(id,3,5,1))return quarantine(id,3,"CLEANUP");
  return Object.freeze({exit:1,memory:1,reason:"BACKED",cleanup:"RELEASED"});`;
 if(source.split(marker).length!==2)throw Error("simulation marker");
 return 'import {randomBytes} from "node:crypto";\nfunction openWorker(){return -1;}\nimport {spawnSync} from "node:child_process";\n'+source.replace(marker,dispatch);
}
