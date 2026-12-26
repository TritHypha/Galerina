import {constants,existsSync,lstatSync,closeSync,fsyncSync,openSync,readSync,writeSync,fstatSync} from "node:fs";
import {createHash} from "node:crypto";
import {isProxy} from "node:util/types";
import {DatabaseSync} from "node:sqlite";
import {isAbsolute} from "node:path";
import {hrtime} from "node:process";
// Translate synchronous operating-system failures at the host boundary.
// Governed policy receives explicit outcomes and never handles exceptions.
const unavailableIO=Object.freeze({ok:false});
function observeHostIO(operation){
 try {
  return Object.freeze({ok:true,value:operation()});
 } catch {
  return unavailableIO;
 }
}
function journalOutcome(operation,unavailable){
 const observed=observeHostIO(operation);
 if(!observed.ok)return unavailable;
 return observed.value;
}
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const fileIdentity=st=>st.dev.toString()+"/"+st.ino.toString();

// Bootstrap is a host observation. An unchecked module cannot authorise its
// own loading. Check a bounded descriptor before admitting any storage work.
const unavailableModule=Object.freeze({ready:false,evidence:0});
const conflictingModule=Object.freeze({ready:false,evidence:-1});
function loadControl(path,size,pin){
 const measured=observeHostIO(()=>lstatSync(path,{bigint:true,throwIfNoEntry:false}));
 if(!measured.ok)return unavailableModule;
 const before=measured.value;
 const matches=st=>st?.isFile()&&st.nlink===1n&&st.size===BigInt(size)&&st.ino!==0n;
 if(!matches(before))return unavailableModule;
 const unchanged=st=>matches(st)&&fileIdentity(st)===fileIdentity(before)&&st.ctimeNs===before.ctimeNs;
 const opened=observeHostIO(()=>openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0)));
 if(!opened.ok)return unavailableModule;
 const fd=opened.value;
 const initial=observeHostIO(()=>fstatSync(fd,{bigint:true}));
 if(!initial.ok||!unchanged(initial.value)){
  observeHostIO(()=>closeSync(fd));
  return unavailableModule;
 }
 const bytes=Buffer.alloc(size+1);
 const count=observeHostIO(()=>readSync(fd,bytes,0,bytes.length,0));
 const after=observeHostIO(()=>fstatSync(fd,{bigint:true}));
 const closed=observeHostIO(()=>closeSync(fd));
 const final=observeHostIO(()=>lstatSync(path,{bigint:true,throwIfNoEntry:false}));
 if(!count.ok||count.value!==size||!after.ok||!unchanged(after.value)||!closed.ok||!final.ok||!unchanged(final.value))return unavailableModule;
 const code=bytes.subarray(0,size);
 if(hash(code)!==pin||!WebAssembly.validate(code))return conflictingModule;
 const module=new WebAssembly.Module(code);
 if(WebAssembly.Module.imports(module).length!==0)return conflictingModule;
 return Object.freeze({ready:true,evidence:1,gate:new WebAssembly.Instance(module).exports});
}
const ownerPolicy=loadControl(new URL("../wasm/owner_policy.wasm",import.meta.url),9483,
 "1890a99cf1ffaa2c4a5b47ed2ca10c8862f86e9755432b8dab139daa66f96928");
const access=loadControl(new URL("../wasm/owner_access.wasm",import.meta.url),582,
 "8daaad7cdb1aaeaecae4f9792afd7a32619c72e2397073162de14bf06ad0026a");
const witness=loadControl(new URL("../wasm/owner_witness.wasm",import.meta.url),288,
 "de6ac324db716207c7fb2c4eb58007a09385153b854320662dbba9f62613c79c");
const policy=loadControl(new URL("../wasm/owner_budget.wasm",import.meta.url),2413, "27fed0f37a730d161211d0ddd8e3c04d0bc246063002f51362bc11041095260f");
const windowPolicy=loadControl(new URL("../wasm/owner_window.wasm",import.meta.url),691,
 "ef9d9a0d50c2c89f78b9371f0f1174c47bfd00aa51594fceb58210a536371aae");
const classPolicy=loadControl(new URL("../wasm/owner_class.wasm",import.meta.url),190,
 "e69c2e8f01b840aea70777b2cf86013c02c1d8edeb0b118e2d322cf644474c84");
const overrunPolicy=loadControl(new URL("../wasm/owner_overrun.wasm",import.meta.url),267,
 "b22a3cd2e9a6a45abef9f9b3455d4a54a1fe9c24d09157be39d4d84db2acf0e8");
const recovery=loadControl(new URL("../wasm/owner_recovery.wasm",import.meta.url),545,
 "b9ffa905ff91343a0cbc0215b47ff305188ebbbafe9dac78498a4de8956e3b7f");
const journalPolicy=loadControl(new URL("../wasm/owner_journal.wasm",import.meta.url),2355,
 "9ce9b3929ee7e29a499ff4f7b9437271ee323aa0b19f28d8796eb5ef51d705b7");
const ledgerFilePolicy=loadControl(new URL("../wasm/owner_ledger_file.wasm",import.meta.url),166,
 "a8c7b86a20546e5444b4046a68d3d7528e6b711b38524fed72f2549508c94700");
const hexDigestPolicy=loadControl(new URL("../wasm/hex_digest.wasm",import.meta.url),1172,
 "7af8e7c849c5a19a6222aaf8614326581c235800f7c17e350a289a6229140c18");
const hostFailurePolicy=loadControl(new URL("../wasm/owner_host_failure_gate.wasm",import.meta.url),993,
 "e07093efd8c089a4b34ca97d33a886b02939befe314f51d0c646575cc35a3fd7");
const allocationLifecyclePolicy=loadControl(new URL("../wasm/allocation_lifecycle_gate.wasm",import.meta.url),1946,
 "89a3071f27402bc4860928e71b7787506404d36e9b684d3e631ecf6a7dfdc37d");
function allocationLifecycleCall(name,...args){
 if(!allocationLifecyclePolicy.ready)return 0;
 const observed=observeHostIO(()=>allocationLifecyclePolicy.gate[name](...args));
 return observed.ok?observed.value:0;
}
const controls=[ownerPolicy,access,witness,policy,windowPolicy,classPolicy,overrunPolicy,recovery,journalPolicy,ledgerFilePolicy,hexDigestPolicy,hostFailurePolicy,allocationLifecyclePolicy];
const policyEvidence=controls.some(m=>m.evidence===-1)?-1:
 controls.every(m=>m.ready===true&&m.evidence===1)?1:0;
const origin="0".repeat(64);
const names="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const integer=v=>Number.isSafeInteger(v)&&v>=-2147483648&&v<=2147483647;
const equal=(a,b)=>Number(a===b);
const MAX=4096;
const receipts=new WeakMap();
const same=(a,b)=>a===b?1:-1;
function isSha256Hex(v){
 if(!hexDigestPolicy.ready||typeof v!=="string")return false;
 const buf=Buffer.from(v,"utf8");
 if(buf.length>128)return false;
 const mem=new Uint8Array(hexDigestPolicy.gate.memory.buffer);
 try {
  mem.set(buf,0);
  return hexDigestPolicy.gate.isLowerSha256HexK3(0,buf.length)===1;
 } finally {
  mem.fill(0,0,buf.length);
 }
}
function sameSha256Hex(a,b){
 if(!hexDigestPolicy.ready||typeof a!=="string"||typeof b!=="string")return -1;
 const ab=Buffer.from(a,"utf8"),bb=Buffer.from(b,"utf8");
 if(ab.length>128||bb.length>128)return -1;
 const mem=new Uint8Array(hexDigestPolicy.gate.memory.buffer);
 try {
  mem.set(ab,0);mem.set(bb,128);
  return hexDigestPolicy.gate.eqSha256HexK3(0,ab.length,128,bb.length);
 } finally {
  mem.fill(0,0,ab.length);mem.fill(0,128,128+bb.length);
 }
}
function sameBytes(a,b){
 if(!hexDigestPolicy.ready||!(a instanceof Uint8Array)||!(b instanceof Uint8Array))return -1;
 const mem=new Uint8Array(hexDigestPolicy.gate.memory.buffer);
 if(a.length+b.length>mem.length)return -1;
 try {
  mem.set(a,0);mem.set(b,a.length);
  return hexDigestPolicy.gate.equalBytesK3(0,a.length,a.length,b.length);
 } finally {
  mem.fill(0,0,a.length+b.length);
 }
}
const JOURNAL_STAGES=Object.freeze(["","CREATE","WRITE","SYNC","VERIFY","CLOSE","REFUSAL_PERSIST","RESTART_CHECK"]);
function journalStageOutcome(stageCode,observed,reason,refusalPersisted=false,lockdown=false){
 const stage=JOURNAL_STAGES[stageCode]??"UNKNOWN";
 if(!journalPolicy.ready){
  return Object.freeze({stage,stageCode,evidence:0,exit:-1,reason:"UNVERIFIED",refusalPersisted:false,lockdown:true});
 }
 const evidence=journalPolicy.gate.journalStageOutcomeK3(stageCode,observed);
 const exit=journalPolicy.gate.journalStageExitK3(stageCode,observed);
 return Object.freeze({stage,stageCode,evidence,exit,reason,refusalPersisted,lockdown});
}
const unverifiedJournalOutcome=Object.freeze({stage:"RESTART_CHECK",stageCode:7,evidence:0,exit:-1,reason:"UNVERIFIED",refusalPersisted:false,lockdown:false});
const refusalMarkerPath=ledgerPath=>ledgerPath+".refusal";
function computeRefusalDigest(p){
 return hash(JSON.stringify(["owner-refusal-v1",p.stage,p.stageCode,p.evidence,p.epoch,p.reason,p.active,p.clearedReason]));
}
function readRefusalMarker(markerPath){
 const stObs=observeHostIO(()=>lstatSync(markerPath,{bigint:true,throwIfNoEntry:false}));
 if(!stObs.ok)return Object.freeze({markerPresent:-1,markerReadable:0,markerValid:0,markerActive:0,digest:"",reason:"REFUSAL_STAT_ERROR"});
 const st=stObs.value;
 if(!st)return Object.freeze({markerPresent:0,markerReadable:1,markerValid:1,markerActive:0,digest:"",reason:"NONE"});
 if(!st.isFile()||st.nlink!==1n||st.ino===0n||st.size===0n||st.size>4096n){
  return Object.freeze({markerPresent:-1,markerReadable:-1,markerValid:-1,markerActive:1,digest:"",reason:"REFUSAL_FILE_INVALID"});
 }
 const opened=observeHostIO(()=>openSync(markerPath,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0)));
 if(!opened.ok)return Object.freeze({markerPresent:1,markerReadable:0,markerValid:0,markerActive:1,digest:"",reason:"REFUSAL_OPEN_ERROR"});
 const rfd=opened.value;
 const before=observeHostIO(()=>fstatSync(rfd,{bigint:true}));
 if(!before.ok||!before.value.isFile()||before.value.nlink!==1n||fileIdentity(before.value)!==fileIdentity(st)||before.value.size!==st.size){
  observeHostIO(()=>closeSync(rfd));
  return Object.freeze({markerPresent:1,markerReadable:-1,markerValid:-1,markerActive:1,digest:"",reason:"REFUSAL_IDENTITY_CONFLICT"});
 }
 const size=Number(st.size);
 const buf=Buffer.alloc(size+1);
 const rd=observeHostIO(()=>readSync(rfd,buf,0,buf.length,0));
 const after=observeHostIO(()=>fstatSync(rfd,{bigint:true}));
 const cl=observeHostIO(()=>closeSync(rfd));
 if(!rd.ok||!after.ok||!cl.ok||rd.value!==size||after.value.ctimeNs!==before.value.ctimeNs){
  return Object.freeze({markerPresent:1,markerReadable:0,markerValid:0,markerActive:1,digest:"",reason:"REFUSAL_READ_ERROR"});
 }
 const parsedObs=observeHostIO(()=>JSON.parse(buf.subarray(0,size).toString("utf8")));
 if(!parsedObs.ok||!parsedObs.value||typeof parsedObs.value!=="object"||Object.getPrototypeOf(parsedObs.value)!==Object.prototype){
  return Object.freeze({markerPresent:1,markerReadable:1,markerValid:-1,markerActive:1,digest:"",reason:"REFUSAL_CORRUPT"});
 }
 const p=parsedObs.value;
 const validShape=typeof p.stage==="string"&&integer(p.stageCode)&&p.stageCode>=1&&p.stageCode<=7
  &&(p.evidence===-1||p.evidence===0||p.evidence===1)&&i32(p.epoch)
  &&typeof p.reason==="string"&&p.reason.length>0&&p.reason.length<=256
  &&(p.active===0||p.active===1)&&typeof p.clearedReason==="string"&&p.clearedReason.length<=256
  &&isSha256Hex(p.digest);
 if(!validShape||sameSha256Hex(p.digest,computeRefusalDigest(p))!==1){
  return Object.freeze({markerPresent:1,markerReadable:1,markerValid:-1,markerActive:1,digest:"",reason:"REFUSAL_DIGEST_MISMATCH"});
 }
 return Object.freeze({markerPresent:1,markerReadable:1,markerValid:1,markerActive:p.active,digest:p.digest,payload:p,reason:p.reason});
}
function evaluateRestartRefusal(ledgerPath){
 const m=readRefusalMarker(refusalMarkerPath(ledgerPath));
 const markerEv=m.payload?m.payload.evidence:-1;
 const evidence=journalPolicy.ready?journalPolicy.gate.journalRestartGateK3(m.markerPresent,m.markerReadable,m.markerValid,m.markerActive,markerEv,0):0;
 const exit=journalPolicy.ready?journalPolicy.gate.journalRestartExitK3(evidence):-1;
 const reason=exit===1?"OK":(m.reason&&m.reason!=="NONE"?m.reason:"RESTART_BLOCKED");
 return Object.freeze({
  stage:"RESTART_CHECK",stageCode:7,evidence,exit,reason,
  refusalPersisted:m.markerPresent===1||m.markerPresent===-1,lockdown:false,
  markerPresent:m.markerPresent,markerValid:m.markerValid,markerActive:m.markerActive,digest:m.digest
 });
}
function writeRefusalMarker(ledgerPath,stageCode,evidence,epoch,reason,active=1,clearedReason=""){
 const markerPath=refusalMarkerPath(ledgerPath);
 const stage=JOURNAL_STAGES[stageCode]??"UNKNOWN";
 const safeReason=typeof reason==="string"&&reason.length>0?reason.slice(0,256):"JOURNAL_FAILURE";
 const safeCleared=typeof clearedReason==="string"?clearedReason.slice(0,256):"";
 const payload={stage,stageCode,evidence,epoch:i32(epoch)?epoch:0,reason:safeReason,active:active===0?0:1,clearedReason:safeCleared};
 const digest=computeRefusalDigest(payload);
 const buf=Buffer.from(JSON.stringify({...payload,digest})+"\n","utf8");
 const opened=observeHostIO(()=>openSync(markerPath,constants.O_WRONLY|constants.O_CREAT|constants.O_TRUNC|(constants.O_NOFOLLOW??0),0o600));
 let persistObserved=0;
 if(opened.ok){
  const rfd=opened.value;
  const st=observeHostIO(()=>fstatSync(rfd,{bigint:true}));
  if(!st.ok||!st.value.isFile()||st.value.nlink!==1n){
   observeHostIO(()=>closeSync(rfd));
   persistObserved=-1;
  } else {
   const wr=observeHostIO(()=>writeSync(rfd,buf,0,buf.length,0));
   const sy=wr.ok&&wr.value===buf.length?observeHostIO(()=>fsyncSync(rfd)):unavailableIO;
   const cl=observeHostIO(()=>closeSync(rfd));
   if(wr.ok&&wr.value===buf.length&&sy.ok&&cl.ok){
    persistObserved=1;
   } else if(wr.ok&&wr.value!==buf.length){
    persistObserved=-1;
   } else {
    persistObserved=0;
   }
  }
 }
 let markerVerified=0;
 if(persistObserved===1){
  const rb=readRefusalMarker(markerPath);
  if(rb.markerPresent===1&&rb.markerReadable===1&&rb.markerValid===1&&rb.markerActive===payload.active&&sameSha256Hex(rb.digest,digest)===1){
   markerVerified=1;
  } else if(rb.markerValid===-1||rb.markerReadable===-1){
   markerVerified=-1;
  } else {
   markerVerified=0;
  }
 }
 const gate=journalPolicy.ready?journalPolicy.gate.journalLockdownGateK3(persistObserved,markerVerified):-1;
 return Object.freeze({persisted:gate===1,lockdown:gate!==1,persistObserved,markerVerified,digest});
}
// An internally valid intent is trusted only for the ledger and issuer to which it is bound.
function readBoundIntent(file){
 const it=readIntent(file);
 if(it.integrity!==1)return it;
 const store=ledgerFile(file,false),issuer=ledgerFile(file+".issuer",false);
 if((store.evidence===1&&it.payload.store!==store.identity)||
    (issuer.evidence===1&&it.payload.issuer!==issuer.identity))
  return Object.freeze({...it,binding:-1,reason:"INTENT_BINDING_MISMATCH"});
 if(store.evidence!==1||issuer.evidence!==1){
  // Standalone WAL recovery can record a refusal before any ledger exists.
  if(it.payload.store===""&&it.payload.issuer===""&&it.state!==1){
   const ledger=observeHostIO(()=>lstatSync(file,{bigint:true,throwIfNoEntry:false}));
   if(ledger.ok&&!ledger.value)return it;
  }
  return Object.freeze({...it,binding:0,reason:"INTENT_BINDING_UNAVAILABLE"});
 }
 return it;
}
function combinedRestart(file,requireIntent=false){
 const marker=evaluateRestartRefusal(file);
 const it=readBoundIntent(file);
 if(!it.present&&!requireIntent){
  const ledger=observeHostIO(()=>lstatSync(file,{bigint:true,throwIfNoEntry:false}));
  if(ledger.ok&&!ledger.value)return marker;
 }
 const evidence=hostGate("hostFailureAdmissionK3",1,1,1,1,1,1,strictK3(marker.evidence),
  it.integrity,it.state,it.binding);
 const exit=evidence===1&&marker.exit===1?1:-1;
 const reason=marker.exit!==1?marker.reason:exit===1?"OK":it.reason;
 const digest=marker.markerActive===1||marker.markerPresent===-1||(marker.markerPresent===1&&marker.markerValid!==1)
  ?marker.digest:(it.present&&it.state!==1?it.digest:marker.digest);
 return Object.freeze({...marker,evidence,exit,reason,digest,
  intentState:it.state,intentIntegrity:it.integrity,intentDigest:it.digest,intentReason:it.reason});
}
export function inspectJournalRefusal(file){
 if(policyEvidence!==1||typeof file!=="string"||!isAbsolute(file)||file.length>4096)return unverifiedJournalOutcome;
 return combinedRestart(file);
}
export function clearJournalRefusal(file,authority){
 if(policyEvidence!==1||!journalPolicy.ready||typeof file!=="string"||!isAbsolute(file)||file.length>4096){
  return Object.freeze({exit:-1,evidence:0,reason:"UNVERIFIED",digest:""});
 }
 if(!authority||typeof authority!=="object"||isProxy(authority)||Object.getPrototypeOf(authority)!==Object.prototype){
  return Object.freeze({exit:-1,evidence:-1,reason:"AUTHORITY_INVALID",digest:""});
 }
 const token=authority.token===1?1:(authority.token===-1?-1:0);
 const expectedDigest=typeof authority.expectedDigest==="string"?authority.expectedDigest:"";
 const reason=typeof authority.reason==="string"&&authority.reason.length>0&&authority.reason.length<=256?authority.reason:"";
 if(reason===""||!isSha256Hex(expectedDigest)){
  return Object.freeze({exit:-1,evidence:-1,reason:"AUTHORITY_INVALID",digest:""});
 }
 const m=readRefusalMarker(refusalMarkerPath(file));
 const it=readBoundIntent(file);
 if(it.present&&it.integrity!==1){
  return Object.freeze({exit:-1,evidence:it.integrity,reason:"RECOVERY_REFUSED",digest:m.digest});
 }
 if(it.integrity===1&&it.binding!==1){
  return Object.freeze({exit:-1,evidence:it.binding,reason:"RECOVERY_REFUSED",digest:m.digest});
 }
 const pendingIntent=it.integrity===1&&it.state!==1;
 if(pendingIntent&&(m.markerPresent===0||(m.markerPresent===1&&m.markerValid===1&&m.markerActive===0))){
  const match=sameSha256Hex(expectedDigest,it.digest);
  const allowed=hostGate("hostFailureRecoveryK3",token,match,it.integrity,it.state,1);
  if(allowed!==1)return Object.freeze({exit:-1,evidence:allowed,reason:"RECOVERY_REFUSED",digest:it.digest});
  const cleared=intentTransition(file,it,1,it.payload.epoch,7);
  return Object.freeze({exit:cleared===1?1:-1,evidence:cleared,reason:cleared===1?"CLEARED":"RECOVERY_PERSIST_FAILED",digest:it.digest});
 }
 const digestMatches=m.markerValid===1?sameSha256Hex(expectedDigest,m.digest):-1;
 const preCheck=journalPolicy.gate.journalRecoveryClearK3(m.markerValid,m.markerActive,token,digestMatches,1);
 if(preCheck!==1){
  return Object.freeze({exit:-1,evidence:preCheck,reason:"RECOVERY_REFUSED",digest:m.digest});
 }
 if(pendingIntent){
  const allowed=hostGate("hostFailureRecoveryK3",token,digestMatches,it.integrity,it.state,1);
  if(allowed!==1)return Object.freeze({exit:-1,evidence:allowed,reason:"RECOVERY_REFUSED",digest:m.digest});
 }
 const p=m.payload;
 const w=writeRefusalMarker(file,p.stageCode,p.evidence,p.epoch,p.reason,0,reason);
 const fsyncVerified=w.persisted?1:0;
 const verdict=journalPolicy.gate.journalRecoveryClearK3(m.markerValid,m.markerActive,token,digestMatches,fsyncVerified);
 if(verdict===1&&pendingIntent){
  const current=readIntent(file);
  const cleared=current.integrity===1&&current.digest===it.digest?intentTransition(file,current,1,current.payload.epoch,7):0;
  if(cleared!==1)return Object.freeze({exit:-1,evidence:cleared,reason:"RECOVERY_PERSIST_FAILED",digest:w.digest});
 }
 return Object.freeze({exit:verdict===1?1:-1,evidence:verdict,reason:verdict===1?"CLEARED":"RECOVERY_PERSIST_FAILED",digest:w.digest});
}
function metadata(path) {
 const measured=observeHostIO(()=>lstatSync(path,{bigint:true,throwIfNoEntry:false}));
 if(!measured.ok)return {ok:false};
 const st=measured.value;
 if(!st?.isFile()||st.nlink!==1n||st.ino===0n||st.size>BigInt(MAX*512))return {ok:false};
 return {ok:true,size:Number(st.size),identity:fileIdentity(st)};
}

// Only read a bounded regular journal. Check the descriptor and path identity
// both before and after reading. No parsing of caller-replaced JSON is needed.
function readJournal(path,identity,bytes) {
 if(!i32(bytes)||bytes>MAX*512)return {ok:false,evidence:0};
 const measured=observeHostIO(()=>metadata(path));
 if(!measured.ok)return {ok:false,evidence:0};
 const st=measured.value;
 if(!st.ok)return {ok:false,evidence:0};
 if(st.identity!==identity||st.size!==bytes)return {ok:false,evidence:-1};
 const openedFile=observeHostIO(()=>openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0)));
 if(!openedFile.ok)return {ok:false,evidence:0};
 const fd=openedFile.value;
 const size=st.size;
 const observed=observeHostIO(()=>fstatSync(fd,{bigint:true}));
 if(!observed.ok){observeHostIO(()=>closeSync(fd));return {ok:false,evidence:0};}
 const opened=observed.value;
 if(!opened.isFile()||fileIdentity(opened)!==identity||opened.size!==BigInt(size)){
  observeHostIO(()=>closeSync(fd));
  return {ok:false,evidence:0};
 }
 const raw=Buffer.alloc(size+1);
 const read=observeHostIO(()=>readSync(fd,raw,0,raw.length,0));
 const stat=observeHostIO(()=>fstatSync(fd,{bigint:true}));
 const closed=observeHostIO(()=>closeSync(fd));
 if(!read.ok||!stat.ok||!closed.ok)return {ok:false,evidence:0};
 const n=read.value,after=stat.value;
 const final=observeHostIO(()=>metadata(path));
 if(!final.ok)return {ok:false,evidence:0};
 const last=final.value;
 if(n!==size||after.ctimeNs!==opened.ctimeNs||!last.ok||last.identity!==identity||last.size!==size)return {ok:false,evidence:0};
 return {ok:true,raw:raw.subarray(0,n)};
}


// Slice 13: a durable intent is armed before every risky journal operation.
// It remains armed after interruption or refusal, independently of the marker.
const intentPath=ledgerPath=>ledgerPath+".intent";
const INTENT_SIZE=1024;
const strictK3=v=>v===1?1:v===-1?-1:0;
function hostGate(name,...args){
 if(!hostFailurePolicy.ready)return 0;
 const observed=observeHostIO(()=>hostFailurePolicy.gate[name](...args));
 return observed.ok?strictK3(observed.value):0;
}
function lifecycleOutcome(stageCode,observed){
 const stage=Number.isInteger(stageCode)&&stageCode>=1&&stageCode<=7?stageCode:0;
 const value=strictK3(observed);
 const evidence=hostGate("hostFailureLifecycleK3",stage,value);
 const codeObs=hostFailurePolicy.ready?observeHostIO(()=>hostFailurePolicy.gate.hostFailureReasonK3(stage,value)):unavailableIO;
 const code=codeObs.ok&&Number.isInteger(codeObs.value)?codeObs.value:0;
 const suffix=evidence===1?"VERIFIED":evidence===-1?"DENIED":"UNKNOWN";
 const name=stage===0?"INVALID_STAGE":JOURNAL_STAGES[stage];
 return Object.freeze({stage:name,stageCode:stage,evidence,exit:evidence===1?1:-1,
  reasonCode:code,reason:name+"_"+suffix});
}
function encodeIntent(p){
 const body={schema:"owner-intent-v1",state:p.state,epoch:p.epoch,sequence:p.sequence,
  stage:p.stage,store:p.store,issuer:p.issuer};
 const digest=hash(JSON.stringify(body));
 const text=JSON.stringify({...body,digest});
 return {digest,bytes:Buffer.from(text.padEnd(INTENT_SIZE-1," ")+"\n","utf8")};
}
function readIntent(ledgerPath){
 const p=intentPath(ledgerPath);
 const bad=(integrity,reason,present=true)=>Object.freeze({present,integrity,state:0,binding:0,digest:"",reason});
 const stObs=observeHostIO(()=>lstatSync(p,{bigint:true,throwIfNoEntry:false}));
 if(!stObs.ok)return bad(0,"INTENT_UNAVAILABLE");
 const st=stObs.value;
 if(!st)return bad(0,"INTENT_MISSING",false);
 if(!st.isFile()||st.nlink!==1n||st.ino===0n||st.size!==BigInt(INTENT_SIZE))return bad(-1,"INTENT_INVALID");
 const identity=fileIdentity(st);
 const read=readJournal(p,identity,INTENT_SIZE);
 if(!read.ok)return bad(read.evidence===-1?-1:0,"INTENT_UNREADABLE");
 const parsed=observeHostIO(()=>JSON.parse(read.raw.toString("utf8")));
 if(!parsed.ok||!parsed.value||typeof parsed.value!=="object")return bad(-1,"INTENT_CORRUPT");
 const v=parsed.value;
 if(v.schema!=="owner-intent-v1"||![1,2,3,4].includes(v.state)||!i32(v.epoch)||
    !Number.isSafeInteger(v.sequence)||v.sequence<0||!i32(v.stage)||v.stage>7||
    typeof v.store!=="string"||typeof v.issuer!=="string"||typeof v.digest!=="string")
  return bad(-1,"INTENT_CORRUPT");
 const encoded=encodeIntent(v);
 if(!encoded.bytes.equals(read.raw))return bad(-1,"INTENT_CORRUPT");
 return Object.freeze({present:true,integrity:1,state:v.state,binding:1,digest:v.digest,identity,
  payload:v,reason:v.state===1?"INTENT_CLEAN":v.state===2?"INTENT_IN_FLIGHT":"INTENT_REFUSED"});
}
function writeIntent(ledgerPath,prior,next,create=false){
 const p=intentPath(ledgerPath);
 const encoded=encodeIntent(next);
 const flags=create?constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL:constants.O_WRONLY;
 const opened=observeHostIO(()=>openSync(p,flags|(constants.O_NOFOLLOW??0),0o600));
 if(!opened.ok)return 0;
 const intentFd=opened.value;
 const st=observeHostIO(()=>fstatSync(intentFd,{bigint:true}));
 let result=0;
 if(st.ok&&st.value.isFile()&&st.value.nlink===1n&&
    (create||(prior&&fileIdentity(st.value)===prior.identity))){
  const wr=observeHostIO(()=>writeSync(intentFd,encoded.bytes,0,INTENT_SIZE,0));
  if(wr.ok&&wr.value===INTENT_SIZE){
   const sy=observeHostIO(()=>fsyncSync(intentFd));
   if(sy.ok)result=1;
  }else if(wr.ok)result=-1;
 }else result=-1;
 const cl=observeHostIO(()=>closeSync(intentFd));
 if(!cl.ok)return 0;
 if(result!==1)return result;
 const saved=readIntent(ledgerPath);
 if(saved.integrity!==1||saved.digest!==encoded.digest||saved.identity!==fileIdentity(st.value))
  return saved.integrity===-1?-1:0;
 return 1;
}
function intentTransition(ledgerPath,prior,state,epoch,stage){
 if(!prior||prior.integrity!==1)return 0;
 const p=prior.payload;
 if(p.sequence>=Number.MAX_SAFE_INTEGER)return -1;
 return writeIntent(ledgerPath,prior,{...p,state,epoch:i32(epoch)?epoch:p.epoch,stage,sequence:p.sequence+1});
}
function intentBinding(it,store,issuer){
 if(it.integrity!==1)return it.integrity;
 return it.payload.store===store&&it.payload.issuer===issuer?1:-1;
}
function markIntentRefusal(ledgerPath,epoch,stage,evidence){
 const it=readIntent(ledgerPath);
 if(it.integrity!==1)return it.integrity===-1?-1:0;
 const state=it.state===4||evidence===-1?4:3;
 if(it.state===state)return 1;
 return intentTransition(ledgerPath,it,state,epoch,stage);
}

export const JOURNAL_GENESIS_HASH=origin;
export const WAL_STATE=Object.freeze({PENDING:1,COMMITTED:2,ABORTED:3,TORN_TAIL:4,CORRUPT_FRAME:5});
const WAL_STATE_CODES=Object.freeze({PENDING:1,COMMITTED:2,ABORTED:3});
const V1_RECORD_KEYS=["sequence","ownerEpoch","allocId","expectedGen","observedGen","observedEpoch","observedId","classToken","consumed","verdict","previous","digest"];
const V2_RECORD_KEYS=["schema","seq","walState","prevHash","payload","entryHash"];

function hasExactKeys(obj,keys){
 const own=Reflect.ownKeys(obj);
 return own.length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
}

export function createWalRecord(spec){
 if(!spec||typeof spec!=="object"||isProxy(spec)||Object.getPrototypeOf(spec)!==Object.prototype){
  return Object.freeze({ok:false,evidence:-1,reason:"SPEC_INVALID"});
 }
 const seq=spec.seq;
 const walState=spec.walState??"COMMITTED";
 const prevHash=spec.prevHash??origin;
 const payload=spec.payload??{};
 if(!integer(seq)||seq<0||seq>MAX||!Object.hasOwn(WAL_STATE_CODES,walState)||!isSha256Hex(prevHash)){
  return Object.freeze({ok:false,evidence:-1,reason:"SPEC_INVALID"});
 }
 const body={schema:"owner-wal-v2",seq,walState,prevHash,payload};
 const encodedBody=observeHostIO(()=>JSON.stringify(body));
 if(!encodedBody.ok||typeof encodedBody.value!=="string"){
  return Object.freeze({ok:false,evidence:-1,reason:"PAYLOAD_INVALID"});
 }
 const entryHash=hash(encodedBody.value);
 const record=Object.freeze({...body,entryHash});
 const line=JSON.stringify(record)+"\n";
 return Object.freeze({ok:true,evidence:1,record,entryHash,line});
}

function classifyWalLine(line){
 const parsed=observeHostIO(()=>JSON.parse(line));
 if(!parsed.ok||!parsed.value||typeof parsed.value!=="object"||Object.getPrototypeOf(parsed.value)!==Object.prototype){
  return {ok:false,walStateCode:WAL_STATE.CORRUPT_FRAME,reason:"CORRUPT_JSON"};
 }
 const obj=parsed.value;
 if(obj.schema==="owner-wal-v2"){
  if(!hasExactKeys(obj,V2_RECORD_KEYS)||!integer(obj.seq)||typeof obj.walState!=="string"){
   return {ok:false,walStateCode:WAL_STATE.CORRUPT_FRAME,reason:"CORRUPT_FRAME"};
  }
  if(!Object.hasOwn(WAL_STATE_CODES,obj.walState)){
   return {ok:false,walStateCode:WAL_STATE.CORRUPT_FRAME,reason:"UNKNOWN_WAL_STATE"};
  }
  const body={schema:"owner-wal-v2",seq:obj.seq,walState:obj.walState,prevHash:obj.prevHash,payload:obj.payload};
  const bodyJson=observeHostIO(()=>JSON.stringify(body));
  if(!bodyJson.ok||typeof bodyJson.value!=="string"){
   return {ok:false,walStateCode:WAL_STATE.CORRUPT_FRAME,reason:"CORRUPT_FRAME"};
  }
  return {
   ok:true,schema:"owner-wal-v2",seq:obj.seq,walStateCode:WAL_STATE_CODES[obj.walState],
   prevHash:obj.prevHash,recordedHash:obj.entryHash,computedHash:hash(bodyJson.value),record:obj
  };
 }
 if(hasExactKeys(obj,V1_RECORD_KEYS)&&integer(obj.sequence)&&obj.sequence>=1){
  const body={sequence:obj.sequence,ownerEpoch:obj.ownerEpoch,allocId:obj.allocId,expectedGen:obj.expectedGen,
   observedGen:obj.observedGen,observedEpoch:obj.observedEpoch,observedId:obj.observedId,
   classToken:obj.classToken,consumed:obj.consumed,verdict:obj.verdict,previous:obj.previous};
  return {
   ok:true,schema:"owner-v1",seq:obj.sequence-1,walStateCode:WAL_STATE.COMMITTED,
   prevHash:obj.previous,recordedHash:obj.digest,computedHash:hash(JSON.stringify(body)),record:obj
  };
 }
 return {ok:false,walStateCode:WAL_STATE.CORRUPT_FRAME,reason:"CORRUPT_FRAME"};
}

function evaluateJournalWalBytes(raw,expectedCount,expectedTail){
 if(!journalPolicy.ready||!Buffer.isBuffer(raw)){
  return Object.freeze({exit:-1,evidence:0,lockdownRequired:0,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"POLICY_UNAVAILABLE"});
 }
 if(raw.length===0){
  if(expectedCount!==undefined&&expectedCount!==0){
   return Object.freeze({exit:-1,evidence:-1,lockdownRequired:-1,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"COUNT_MISMATCH"});
  }
  if(expectedTail!==undefined&&sameSha256Hex(origin,expectedTail)!==1){
   return Object.freeze({exit:-1,evidence:-1,lockdownRequired:-1,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"TAIL_MISMATCH"});
  }
  return Object.freeze({exit:1,evidence:1,lockdownRequired:1,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"OK"});
 }
 const text=raw.toString("utf8");
 if(!text.endsWith("\n")){
  const entryVerdict=journalPolicy.gate.journalWalRecoveryEntryK3(WAL_STATE.TORN_TAIL,1,-1,-1);
  const overall=journalPolicy.gate.journalWalRecoveryCombineK3(1,entryVerdict,WAL_STATE.TORN_TAIL);
  const lockdownRequired=journalPolicy.gate.journalWalLockdownRequiredK3(WAL_STATE.TORN_TAIL,overall);
  const exit=journalPolicy.gate.journalWalRecoveryExitK3(overall);
  return Object.freeze({exit,evidence:overall,lockdownRequired,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"TORN_TAIL"});
 }
 const lines=text.slice(0,-1).split("\n");
 if(lines.length>MAX){
  const entryVerdict=journalPolicy.gate.journalWalRecoveryEntryK3(WAL_STATE.CORRUPT_FRAME,1,-1,-1);
  const overall=journalPolicy.gate.journalWalRecoveryCombineK3(1,entryVerdict,WAL_STATE.CORRUPT_FRAME);
  const lockdownRequired=journalPolicy.gate.journalWalLockdownRequiredK3(WAL_STATE.CORRUPT_FRAME,overall);
  const exit=journalPolicy.gate.journalWalRecoveryExitK3(overall);
  return Object.freeze({exit,evidence:overall,lockdownRequired,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"FRAME_LIMIT_EXCEEDED"});
 }
 let priorHash=origin,expectedSeq=0,overall=1,lockdownRequired=1,reason="OK";
 let committedCount=0,abortedCount=0,pendingTailCount=0;
 const entries=[];
 for(let i=0;i<lines.length;i++){
  const isTail=i===lines.length-1?1:0;
  const classified=classifyWalLine(lines[i]);
  if(!classified.ok){
   const ev=journalPolicy.gate.journalWalRecoveryEntryK3(classified.walStateCode,isTail,-1,-1);
   overall=journalPolicy.gate.journalWalRecoveryCombineK3(overall,ev,classified.walStateCode);
   lockdownRequired=journalPolicy.gate.journalWalLockdownRequiredK3(classified.walStateCode,overall);
   reason=classified.reason;
   break;
  }
  const missingPrev=classified.prevHash===null||classified.prevHash===undefined||classified.prevHash==="";
  const missingRec=classified.recordedHash===null||classified.recordedHash===undefined||classified.recordedHash==="";
  let hashesComplete=1;
  if(missingPrev||missingRec){
   hashesComplete=0;
  } else if(!isSha256Hex(classified.prevHash)||!isSha256Hex(classified.recordedHash)){
   hashesComplete=-1;
  }
  const genesisPrevMatch=classified.seq===0?(hashesComplete===0?0:(hashesComplete===-1?-1:sameSha256Hex(classified.prevHash,origin))):1;
  const prevHashMatch=hashesComplete===0?0:(hashesComplete===-1?-1:sameSha256Hex(classified.prevHash,priorHash));
  const entryHashMatch=hashesComplete===0?0:(hashesComplete===-1?-1:sameSha256Hex(classified.computedHash,classified.recordedHash));
  const chainVerdict=journalPolicy.gate.journalHashChainStepK3(
   classified.seq,expectedSeq,genesisPrevMatch,prevHashMatch,entryHashMatch,hashesComplete
  );
  const entryVerdict=journalPolicy.gate.journalWalRecoveryEntryK3(classified.walStateCode,isTail,chainVerdict,1);
  overall=journalPolicy.gate.journalWalRecoveryCombineK3(overall,entryVerdict,classified.walStateCode);
  const stepLockdown=journalPolicy.gate.journalWalLockdownRequiredK3(classified.walStateCode,overall);
  if(stepLockdown===-1)lockdownRequired=-1;
  else if(stepLockdown===0&&lockdownRequired===1)lockdownRequired=0;
  entries.push(Object.freeze({seq:classified.seq,walStateCode:classified.walStateCode,chainVerdict,entryVerdict,entryHash:classified.recordedHash??""}));
  if(overall===-1){
   if(classified.seq!==expectedSeq)reason="SEQ_MISMATCH";
   else if(classified.seq===0&&genesisPrevMatch===-1)reason="GENESIS_MISMATCH";
   else if(prevHashMatch===-1)reason="PREV_HASH_MISMATCH";
   else if(entryHashMatch===-1)reason="ENTRY_HASH_MISMATCH";
   else if(classified.walStateCode===WAL_STATE.PENDING&&isTail!==1)reason="INTERIOR_PENDING";
   else reason="WAL_CHAIN_DENIED";
   break;
  }
  if(classified.walStateCode===WAL_STATE.COMMITTED&&entryVerdict===1){
   committedCount++;
   priorHash=classified.recordedHash;
   expectedSeq++;
  } else if(classified.walStateCode===WAL_STATE.ABORTED&&entryVerdict===0){
   abortedCount++;
   priorHash=classified.recordedHash;
   expectedSeq++;
  } else if(classified.walStateCode===WAL_STATE.PENDING&&entryVerdict===0){
   pendingTailCount++;
   expectedSeq++;
   if(reason==="OK")reason="PENDING_TAIL_WITHHELD";
  } else if(entryVerdict===0&&reason==="OK"){
   reason="HASH_UNVERIFIED";
  }
 }
 if(overall!==-1&&expectedCount!==undefined&&lines.length!==expectedCount){
  overall=-1;lockdownRequired=-1;reason="COUNT_MISMATCH";
 }
 if(overall===1&&expectedTail!==undefined&&sameSha256Hex(priorHash,expectedTail)!==1){
  overall=-1;lockdownRequired=-1;reason="TAIL_MISMATCH";
 }
 const exit=journalPolicy.gate.journalWalRecoveryExitK3(overall);
 return Object.freeze({
  exit,evidence:overall,lockdownRequired,committedCount,abortedCount,pendingTailCount,
  tailHash:priorHash,entries:Object.freeze(entries),reason
 });
}

export function recoverJournalWal(input,options={}){
 if(policyEvidence!==1||!journalPolicy.ready){
  return Object.freeze({exit:-1,evidence:0,lockdownRequired:0,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"POLICY_UNAVAILABLE",refusalPersisted:false,lockdown:false,refusalDigest:""});
 }
 let raw=null;
 if(Buffer.isBuffer(input)){
  raw=input;
 } else if(typeof input==="string"){
  raw=Buffer.from(input,"utf8");
 } else if(input&&typeof input==="object"&&typeof input.path==="string"&&isAbsolute(input.path)&&input.path.length<=4096){
  const st=metadata(input.path);
  if(!st.ok){
   return Object.freeze({exit:-1,evidence:0,lockdownRequired:0,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"FILE_UNAVAILABLE",refusalPersisted:false,lockdown:false,refusalDigest:""});
  }
  const readObs=readJournal(input.path,st.identity,st.size);
  if(!readObs.ok){
   return Object.freeze({exit:-1,evidence:readObs.evidence,lockdownRequired:readObs.evidence===-1?-1:0,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"READ_FAILED",refusalPersisted:false,lockdown:false,refusalDigest:""});
  }
  raw=readObs.raw;
 } else {
  return Object.freeze({exit:-1,evidence:-1,lockdownRequired:-1,committedCount:0,abortedCount:0,pendingTailCount:0,tailHash:origin,entries:Object.freeze([]),reason:"INPUT_INVALID",refusalPersisted:false,lockdown:false,refusalDigest:""});
 }
 const res=evaluateJournalWalBytes(raw,options?.expectedCount,options?.expectedTail);
 let refusalPersisted=false,lockdown=false,refusalDigest="";
 if(res.lockdownRequired===-1&&typeof options?.ledgerFile==="string"&&isAbsolute(options.ledgerFile)&&options.ledgerFile.length<=4096){
  const recoveryEpoch=i32(options.epoch)?options.epoch:0;
  const priorIntent=readIntent(options.ledgerFile);
  let armed=0;
  if(priorIntent.present)armed=markIntentRefusal(options.ledgerFile,recoveryEpoch,4,-1);
  else if(priorIntent.reason==="INTENT_MISSING"){
   const ledger=observeHostIO(()=>lstatSync(options.ledgerFile,{bigint:true,throwIfNoEntry:false}));
   if(ledger.ok&&!ledger.value)
    armed=writeIntent(options.ledgerFile,null,{state:4,epoch:recoveryEpoch,sequence:1,stage:4,store:"",issuer:""},true);
  }
  const w=writeRefusalMarker(options.ledgerFile,4,-1,integer(options.epoch)?options.epoch:0,"JOURNAL_WAL_"+res.reason,1,"");
  refusalPersisted=w.persisted;
  lockdown=w.lockdown;
  refusalDigest=w.digest;
 }
 return Object.freeze({...res,refusalPersisted,lockdown,refusalDigest});
}

function verifyBytes(a) {
 if(!a||!witness.ready||!journalPolicy.ready||!i32(a.count)||!i32(a.bytes)||typeof a.path!=="string")return 0;
 const pathValid=!a.path.includes("\0")&&isAbsolute(a.path)?1:0;
 const identityValid=typeof a.identity==="string"&&/^\d+\/\d+$/.test(a.identity)?1:0;
 const digestsValid=[a.digest,a.content].every(isSha256Hex)?1:0;
 if(journalPolicy.gate.journalAnchorBoundsK3(a.count,a.bytes,a.path.length,pathValid,identityValid,digestsValid)!==1)return 0;
 const file=readJournal(a.path,a.identity,a.bytes);
 if(!file.ok)return file.evidence;
 if(sameSha256Hex(hash(file.raw),a.content)!==1)return -1;
 const wal=evaluateJournalWalBytes(file.raw,a.count,a.digest);
 return witness.gate.ownerWitnessK3(1,1,same(wal.entries.length,a.count),sameSha256Hex(wal.tailHash,a.digest),wal.evidence);
}

// This compatibility assertion is diagnostic. An anchor supplied by a caller
// is never an authority, even if every link has been recomputed.
export function verifyJournal(path,anchor){
 if(!receipts.has(anchor))return false;
 const observed=observeHostIO(()=>receipts.get(anchor)(path));
 return observed.ok&&observed.value===1;
}

// Only the composing host has this port. It supplies fresh facts for one
// synchronous operation. The handle and its public consumer cannot issue grants.
const accessPorts=new WeakMap();
const facts=["owner","allocation","generation","op","grant","complete","current","authoritative","applicable","effectAuth"];
const withheld=Object.freeze({entitlement:0,permission:0,memory:0,exit:-1,reason:"UNVERIFIED"});
const unverifiedPolicy=Object.freeze({...withheld,policyEvidence,reason:"POLICY",cleanup:"NONE"});
const blockedPort=Object.freeze({journalLifecycle:()=>Object.freeze({CREATE:lifecycleOutcome(1,0)}),inspect:()=>unverifiedPolicy,cancel:()=>unverifiedPolicy,run:()=>unverifiedPolicy,
 close:()=>unverifiedPolicy,decide:()=>unverifiedPolicy,lastJournalOutcome:()=>unverifiedJournalOutcome});
const blockedOwner=Object.freeze({handle:()=>unverifiedPolicy,consume:()=>-1,anchor:()=>unverifiedPolicy,close:()=>-1,
 lastJournalOutcome:()=>journalStageOutcome(1,0,"JOURNAL_CREATE")});

export function createAccessPort(file,profile,previous) {
 if(policyEvidence!==1)return blockedPort;
 const ledger=openLedger(file,profile,previous);
 const endpoints=new WeakMap();
 const port=Object.freeze({
  inspect:ledger.inspect,
  cancel:ledger.cancel,
  run:ledger.run,
  close:ledger.close,
  lastJournalOutcome:ledger.lastJournalOutcome,
  journalLifecycle:ledger.journalLifecycle,
  decide(owner,request,evidence) {
   if(!endpoints.has(owner))return withheld;
   return endpoints.get(owner)(request,evidence,ledger);
  }
 });
 accessPorts.set(port,{endpoints,ledger});
 return port;
}

// Real caller boundary: only an exact +1 from the caller and the current
// durable ledger state can release a synchronous effect.
export function runOwnerCallerK3(port,raw,effect){
 const account=accessPorts.get(port);
 const caller=strictK3(raw);
 if(!account||typeof effect!=="function"||isProxy(effect)){
  const evidence=caller===-1?-1:0;
  return Object.freeze({exit:-1,evidence,reason:evidence===-1?"CALLER_DENIED":"CALLER_UNKNOWN"});
 }
 const result=account.ledger.scope(4,()=>{
  const evidence=account.ledger.callerAdmission(raw);
  if(evidence!==1)return Object.freeze({exit:-1,evidence:strictK3(evidence),
   reason:evidence===-1?"CALLER_DENIED":"CALLER_UNKNOWN"});
  const performed=observeHostIO(effect);
  if(!performed.ok){
   account.ledger.failScope();
   return Object.freeze({exit:-1,evidence:0,reason:"CALLER_EFFECT_UNKNOWN"});
  }
  return Object.freeze({exit:1,evidence:1,reason:"CALLER_VERIFIED",value:performed.value});
 },()=>{
  const evidence=account.ledger.callerAdmission(raw);
  return Object.freeze({exit:-1,evidence:evidence===-1?-1:0,
   reason:evidence===-1?"CALLER_DENIED":"CALLER_UNKNOWN"});
 });
 return result;
}

export function verifyJournalOutcome(path,anchor){
 if(!receipts.has(anchor))return lifecycleOutcome(4,0);
 const observed=observeHostIO(()=>receipts.get(anchor)(path));
 return lifecycleOutcome(4,observed.ok?observed.value:0);
}

// A private controller may compare one pending reservation with one
// reference computation. Neither the observation nor its fields are grants.
const missingReview=Object.freeze({exit:-1,memory:0});
export function beginReservationReview(port,ticket){
 const account=accessPorts.get(port);
 if(!account)return missingReview;
 return account.ledger.beginReview(ticket);
}
export function finishReservationReview(port,ticket,observation){
 const account=accessPorts.get(port);
 if(!account)return missingReview;
 const memory=account.ledger.finishReview(ticket,observation);
 return Object.freeze({exit:witness.gate.ownerWitnessExit(memory),memory});
}

// A trusted controller can only surrender a pending ticket here. No
// reported residue count, including zero, can attest an independent wipe.
export function reportUnresolvedCopy(port,ticket,residualBytes){
 const account=accessPorts.get(port);
 if(!account)return unknown;
 return account.ledger.withholdCopy(ticket,residualBytes);
}

function readEvidence(input,o) {
 if(!input || typeof input!=="object" || isProxy(input) ||
    Object.getPrototypeOf(input)!==Object.prototype || Reflect.ownKeys(input).length!==facts.length)return [];
 const values=facts.map(key=>Object.getOwnPropertyDescriptor(input,key));
 if(!values.every(d=>d?.enumerable===true && Object.hasOwn(d,"value") &&
     integer(d.value) && !Object.is(d.value,-0)))return [];
 const [owner,allocation,generation,op,...tokens]=values.map(d=>d.value);
 if(owner!==o.owner || allocation!==o.allocation || generation!==o.generation || op!==o.op)return [];
 return tokens;
}

// Fungi composes each observation with independent lifecycle verdicts.
function admissionEvidence(inputs){
 return ownerPolicy.gate.ownerAdmissionK3(...names.map(k=>inputs[k]));
}

// Only the current, bound observation reaches the Fungi policy. Keep these
// inputs inside the call. A reservation never supplies the dispatch verdict.
function authorityFor(input,operation){
 const tokens=readEvidence(input,operation);
 if(tokens.length!==6)return {tokens,entitlement:0,permission:0};
 const entitlement=access.gate.memoryEntitlementK3(...tokens.slice(0,5));
 const permission=access.gate.k3AclEvaluate(...tokens);
 return {tokens,entitlement,permission};
}

// An owner issues a single allocation and advances its generation on consumption.
// A new owner needs a new file and a fresh externally issued epoch.
export function createOwner(path,epoch,allocId,initialGeneration,port){
 if(policyEvidence!==1)return blockedOwner;
 if(![epoch,allocId,initialGeneration].every(x=>integer(x)&&x>0)||initialGeneration>2147483646)
  return blockedOwner;
 if(typeof path!=="string"||!isAbsolute(path)||path.length>4096)return blockedOwner;
 const binding=accessPorts.get(port);
 if(!binding)return blockedOwner;
 const account=binding.ledger.inspect();
 if(account.exit!==1||account.epoch!==epoch)return blockedOwner;
 let createdFd=null;
 const creation=binding.ledger.scope(1,()=>{
  const opened=observeHostIO(()=>openSync(path,"ax+",0o600));
  if(!opened.ok){
   return {ok:false,outcome:lifecycleOutcome(1,0)};
  }
  createdFd=opened.value;
  const connected=observeHostIO(()=>binding?.ledger.bind(path,epoch,allocId,createdFd)??unbound);
  if(!connected.ok){
   binding.ledger.failScope();
   const closeResult=observeHostIO(()=>closeSync(createdFd));
   createdFd=null;
   return {ok:false,outcome:binding.ledger.noteLifecycle(1,0),close:lifecycleOutcome(5,closeResult.ok?1:0)};
  }
  if(connected.value===unbound){
   return {ok:true,value:connected.value,outcome:lifecycleOutcome(1,0)};
  }
  return {ok:true,value:connected.value,outcome:binding.ledger.noteLifecycle(1,1)};
 },()=>null);
 if(!creation||!creation.ok){
  if(createdFd!==null)observeHostIO(()=>closeSync(createdFd));
  const outcome=creation?.outcome??lifecycleOutcome(1,0);
  return Object.freeze({...blockedOwner,journalLifecycle:()=>Object.freeze({CREATE:outcome})});
 }
 const fd=createdFd;
 const rawJournal=creation.value;
 const journal=Object.freeze({
  begin:()=>{
   const out=binding.ledger.scope(2,()=>journalOutcome(()=>rawJournal.begin(),-1),()=>-1);
   if(out!==1)binding.ledger.failScope();
   return out;
  },
  verify:(...args)=>{
   const out=binding.ledger.scope(4,()=>{
    const value=journalOutcome(()=>rawJournal.verify(...args),0);
    if(value===1)binding.ledger.noteLifecycle(4,1);
    return value;
   },()=>0);
   return out;
  },
  append:(...args)=>{
   const out=binding.ledger.scope(2,()=>journalOutcome(()=>rawJournal.append(...args),-1),()=>-1);
   if(out!==1)binding.ledger.failScope();
   return out;
  },
 });
 let generation=initialGeneration,count=0,tail=origin,failed=false,closed=false;
 const fields=[...names.filter(x=>!["expectedOwner","expectedAllocation","expectedGeneration",
  "chunk","used","ceiling","active","chunks"].includes(x)),"bytes"];
 function record(o){
  failed=true;
  const result=recordOnce(o);
  if(result!==1)binding.ledger.failScope();
  return result;
 }
 function recordOnce(o){
  failed=true;
  if(journal.begin()!==1)return -1;
  if(count>=MAX)return -1;
  const body={sequence:count+1,ownerEpoch:epoch,allocId,expectedGen:generation,
   observedGen:o.generation,observedEpoch:o.owner,observedId:o.allocation,
   classToken:o.classToken,consumed:o.consumed,verdict:-1,previous:tail};
  const digest=hash(JSON.stringify(body)),b=Buffer.from(JSON.stringify({...body,digest})+"\n");
  if(ownerPolicy.gate.admitRefusalRecordK3(count,body.sequence,body.verdict,equal(tail,body.previous),
    equal(digest,hash(JSON.stringify(body))),1)!==1)return -1;
  if(!journalPolicy.ready||journalPolicy.gate.journalHashChainStepK3(count,count,
    count===0?sameSha256Hex(body.previous,origin):1,sameSha256Hex(body.previous,tail),
    sameSha256Hex(digest,hash(JSON.stringify(body))),1)!==1)return -1;
  if(journal.append(count,tail,b,digest)!==1)return -1;
  count++;tail=digest;
  failed=false;
  return 1;
 }
 function decide(request,evidence,ledger){
  if(closed||failed||!access.ready)return withheld;
  return binding.ledger.scope(2,()=>decideObserved(request,evidence,ledger),()=>{
   const state=binding.ledger.callerAdmission(0);
   if(state===-1)return Object.freeze({...withheld,memory:-1,reason:"JOURNAL"});
   return withheld;
  });
 }
 function decideObserved(request,evidence,ledger){
  if(closed||failed||!access.ready)return withheld;
  if(!request||typeof request!=="object"||isProxy(request)||Object.getPrototypeOf(request)!==Object.prototype
    ||Reflect.ownKeys(request).length!==fields.length)return withheld;
  const entries=fields.map(k=>Object.getOwnPropertyDescriptor(request,k));
  if(!entries.every(d=>d?.enumerable===true&&Object.hasOwn(d,"value")&&integer(d.value)&&!Object.is(d.value,-0)))return withheld;
  const values=entries.map(d=>d.value);
  const o=Object.fromEntries(fields.map((x,i)=>[x,values[i]]));
  o.expectedOwner=epoch;o.expectedAllocation=allocId;o.expectedGeneration=generation;
  // The decoded class and actual owner snapshot are present here. A caller's
  // separate freshness claim cannot turn a known stale handle into ambiguity.
  const identity=ownerPolicy.gate.ownerIdentityK3(o.owner,epoch,o.allocation,allocId,o.generation,generation,1);
  const ownership=ownerPolicy.gate.k3LifeM02Ownership(o.classToken,1);
  const reuse=ownerPolicy.gate.refusedReuseK3(o.owner,o.allocation,generation,o.generation,o.classToken,o.consumed);
  const memory=classPolicy.gate.ownerClassEvidence(identity,ownership,o.consumed,reuse);
  if(classPolicy.gate.ownerClassExit(memory)!==1){
   if(record(o)!==1)return Object.freeze({...withheld,memory,reason:"JOURNAL"});
   return Object.freeze({...withheld,memory,reason:"IDENTITY"});
  }
  // The K3 verdict and the next-generation value are separate results.
  // Only a verified +1 verdict may release a generation value.
  const nextVerdict=ownerPolicy.gate.ownerNextGenerationK3(o.owner,epoch,o.allocation,allocId,generation,generation,1);
  if(nextVerdict!==1)return withheld;
  const nextGeneration=ownerPolicy.gate.ownerNextGeneration(o.owner,epoch,o.allocation,allocId,generation,generation,1);
  if(!integer(nextGeneration)||nextGeneration<=generation)return withheld;
  const {tokens,entitlement,permission}=authorityFor(evidence,o);
  const caller=hostGate("hostFailureCombineK3",strictK3(entitlement),strictK3(permission));
  if(caller!==1||!ledger)return Object.freeze({...withheld,entitlement,permission});
  // Journal readback precedes the debit. A failed check cannot issue a ticket.
  failed=true;
  const observed=journal.verify(count,tail);
  const admitted=ledger.callerAdmission(observed);
  if(admitted!==1||!witness.ready||witness.gate.ownerWitnessExit(observed)!==1)
   return Object.freeze({...withheld,memory:admitted!==1?admitted:0,reason:"JOURNAL"});
  const ticket=ledger.reserve(o,figures=>{
   const inputs={...o,...figures};
   // The single ticket covers only its exact byte extent. Ask the same
   // M05 Fungi policy about that bound as well as the declared copy limit.
   // The rounded page charge is never an allocation of extra payload bytes.
   const admission=admissionEvidence(inputs);
   const extent=ownerPolicy.gate.k3LifeM05Custody(o.tracked,o.amount,o.bytes,o.evidence);
   const memory=ownerPolicy.gate.k3LifeAnd(admission,extent);
   // A missing field in the original compound check may have hidden a
   // measured overrun. This observation cannot upgrade a refusal.
   if(memory===0){
    const overrun=overrunPolicy.gate.ownerOverrunK3(o.amount,o.bytes,o.maxCopy,
     o.retainedBytes,o.maxBytes,o.retainedHandles,o.maxHandles,o.evidence);
    return ownerPolicy.gate.k3LifeAnd(memory,overrun);
   }
   if(access.gate.memoryEffectExitK3(...tokens,memory)!==1)return memory===-1?-1:0;
   return 1;
  },()=>!closed&&!failed&&ownerPolicy.gate.ownerLeaseBindingK3(o.owner,epoch,o.allocation,allocId,o.generation,generation,1)===1&&journal.verify(count,tail)===1);
  failed=false;
  if(ticket.exit!==1)return Object.freeze({...ticket,entitlement,permission});
  generation=nextGeneration;
  return Object.freeze({...ticket,entitlement,permission,ticket});
 }
 const owner=Object.freeze({
  handle(){if(closed||failed)return unverifiedPolicy;return {owner:epoch,allocation:allocId,generation};},
  consume(request){
   // Legacy entry cannot reserve. Malformed input is an explicit refusal.
   return decide(request,{}).exit;
  },
  anchor(){
   if(failed||closed)return unverifiedPolicy;
   const anchor=Object.freeze({count,digest:tail});
   receipts.set(anchor,file=>file===path&&!closed&&!failed?journal.verify(anchor.count,anchor.digest):0);
   return anchor;
  },
  close(){
   if(closed)return -1;
   closed=true;
   let attempted=false,closeResult=-1;
   function closeFd(){
    if(!observeHostIO(()=>closeSync(fd)).ok)return -1;
    return 1;
   }
   const closeOnce=()=>{
    if(attempted)return closeResult;
    attempted=true;
    closeResult=closeFd();
    binding.ledger.noteLifecycle(5,closeResult===1?1:0);
    if(closeResult!==1)binding.ledger.persistRefusal(5,0,"JOURNAL_CLOSE");
    return closeResult;
   };
   const result=binding.ledger.scope(5,closeOnce,()=>-1,false,true);
   // Releasing a descriptor is cleanup. It never clears a retained refusal.
   if(!attempted)return closeOnce();
   return result===1&&closeResult===1?1:-1;
  },
  closeOutcome(){return this.close()===1?lifecycleOutcome(5,1):lifecycleOutcome(5,0);},
  journalLifecycle:binding.ledger.journalLifecycle,
  lastJournalOutcome:binding.ledger.lastJournalOutcome
 });
 if(binding)binding.endpoints.set(owner,decide);
 return owner;
}

// Private storage adapter. Only the controller opens this file in its protected
// directory. Workers get neither the path nor the port. No RPC or payload input.


const i32=x=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=0&&x<=2147483647;
const refuse=(reason,cleanup="NONE",memory=0)=>Object.freeze({exit:-1,memory,reason,cleanup});
const unknown=refuse("UNVERIFIED");
const inactive=Object.freeze({
 scope:(stage,operation,fallback)=>fallback(),
 noteLifecycle:(stage,observed)=>lifecycleOutcome(stage,observed),
 journalLifecycle:()=>Object.freeze({}),
 callerAdmission:raw=>strictK3(raw)===-1?-1:0,
 failScope:()=>{},
 withholdCopy:()=>unknown,beginReview:()=>missingReview,finishReview:()=>0,bind:()=>unbound,inspect:()=>unknown,reserve:()=>unknown,run:()=>unknown,
 cancel:()=>unknown,close:()=>unknown,persistRefusal:()=>unverifiedJournalOutcome,lastJournalOutcome:()=>unverifiedJournalOutcome});

const unavailableWindow=()=>false;
const clockOrigin=x=>Number.isSafeInteger(x)&&x>0;

// Wall time can shorten the measured profile. A backwards jump cannot renew
// it. Measure elapsed time independently, starting before the wall sample.
// Only a fresh controller with new evidence may start another window.
function controllerWindow(expires,epoch){
 if(!windowPolicy.ready||!clockOrigin(expires))return unavailableWindow;
 const start=hrtime.bigint();
 const wallStart=Date.now();
 if(typeof start!=="bigint"||start<0n||!clockOrigin(wallStart))return unavailableWindow;
 const duration=expires-wallStart;
 if(!i32(duration))return unavailableWindow;
 let last=start,priorWall=0,priorElapsed=0,active=true;
 function sample(){
  if(!active)return false;
  active=false;
  const wallNow=Date.now();
  const tick=hrtime.bigint();
  if(!clockOrigin(wallNow)||typeof tick!=="bigint"||tick<last)return false;
  const milliseconds=(tick-start)/1000000n;
  if(milliseconds>2147483647n)return false;
  const elapsed=Number(milliseconds),wall=wallNow-wallStart;
  if(!i32(wall)||!i32(elapsed))return false;
  const observed=windowPolicy.gate.ownerWindowK3(epoch,duration,priorWall,wall,priorElapsed,elapsed);
  if(observed!==1)return false;
  last=tick;
  priorWall=wall;
  priorElapsed=elapsed;
  active=true;
  return true;
 }
 return sample;
}

const profileKeys=["page","cap","applicable","outside","slots","measured","expires"];
function profileValues(input) {
 if(!input||typeof input!=="object"||isProxy(input)||Object.getPrototypeOf(input)!==Object.prototype
    ||Reflect.ownKeys(input).length!==profileKeys.length)return [];
 const entries=profileKeys.map(k=>Object.getOwnPropertyDescriptor(input,k));
 if(!entries.every(d=>d?.enumerable===true&&Object.hasOwn(d,"value")&&Number.isSafeInteger(d.value)))return [];
 const values=entries.map(d=>d.value);
 if(!values.slice(0,6).every(i32))return [];
 return values;
}


const externalSchema=`
 CREATE TABLE issuer.head(id INTEGER PRIMARY KEY CHECK(id=1), epoch INTEGER, store TEXT,
   journal_state TEXT CHECK(typeof(journal_state)='text' AND journal_state IN ('SEALED','WRITING'))) STRICT;
 CREATE TABLE issuer.anchors(epoch INTEGER,allocation INTEGER,path TEXT UNIQUE,identity TEXT,
  count INTEGER,digest TEXT,content TEXT,bytes INTEGER, PRIMARY KEY(epoch,allocation)) STRICT;`;
// Two protected files must attest to the same bounded, ordered state. A single
// surviving copy detects a lost row, a partial rollback or a replaced file.
// This local proof cannot authenticate a simultaneous rollback of both stores.
const proofSchema=`
 CREATE TABLE main.ledger_proof(id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT CHECK(typeof(digest)='text')) STRICT;
 CREATE TABLE issuer.ledger_proof(id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT CHECK(typeof(digest)='text')) STRICT;`;
function pairFormat(db){
 const tables=db.prepare(`SELECT
  (SELECT count(*) FROM main.sqlite_schema WHERE type='table' AND name IN ('controller','charges','ledger_proof')) AS budget,
  (SELECT count(*) FROM issuer.sqlite_schema WHERE type='table' AND name IN ('head','anchors','ledger_proof')) AS issuer`).get();
 if(tables.budget!==3||tables.issuer!==3)return false;
 const required=[
  ["main","controller","id epoch cap slots"],
  ["main","charges","epoch allocation generation bytes cost state"],
  ["issuer","head","id epoch store journal_state"],
  ["issuer","anchors","epoch allocation path identity count digest content bytes"],
  ["main","ledger_proof","id digest"],["issuer","ledger_proof","id digest"]
 ];
 for(const [schema,table,fields] of required){
  const columns=db.prepare("SELECT name FROM pragma_table_info(?,?) ORDER BY cid LIMIT 9").all(table,schema);
  if(columns.map(col=>col.name).join(" ")!==fields)return false;
 }
 if(db.prepare("PRAGMA main.journal_mode").get().journal_mode!=="delete")return false;
 return db.prepare("PRAGMA issuer.journal_mode").get().journal_mode==="delete";
}

// A separate, fixed-size record survives closing the controller. It is
// meaningful only while its storage is protected from the pair's writers.
// The binding detects substitution. It does not authenticate a writer.
function restartRecord(path,identity,store,external){
 const size=132;
 let expected=Buffer.alloc(0);
 function encode(epoch,digest){
  const bytes=Buffer.alloc(size);
  bytes.writeUInt32BE(epoch);
  bytes.write(digest,4,64,"ascii");
  bytes.write(hash(JSON.stringify(["owner-restart-v1",identity,store,external,epoch,digest])),68,64,"ascii");
  return bytes;
 }
 function inspect(length){
  const current=ledgerFile(path,length===0);
  if(current.evidence!==1)return {evidence:0};
  if(current.identity!==identity)return {evidence:-1};
  const observed=readJournal(path,identity,length);
  if(!observed.ok)return {evidence:observed.evidence};
  return {evidence:1,bytes:observed.raw};
 }
 function load(){
  const row=inspect(size);
  if(row.evidence!==1)return {epoch:0,binding:row.evidence,digest:""};
  const epoch=row.bytes.readUInt32BE(0);
  if(!i32(epoch)||epoch===0)return {epoch:0,binding:0,digest:""};
  const digest=row.bytes.toString("latin1",4,68);
  if(!isSha256Hex(digest))return {epoch:0,binding:0,digest:""};
  const binding=sameBytes(row.bytes,encode(epoch,digest));
  expected=row.bytes;
  return {epoch,binding,digest};
 }
 function check(){
  const row=inspect(expected.length);
  if(row.evidence!==1)return row.evidence;
  return sameBytes(row.bytes,expected);
 }
 // The caller holds BEGIN IMMEDIATE across check, write, readback and
 // database commit. A crash in the gap leaves divergent evidence. Withhold
 // that state for review without repairing either side from the other.
 function publish(epoch,digest){
  if(!i32(epoch)||epoch===0||!isSha256Hex(digest))return 0;
  const prior=check();
  if(prior!==1)return prior;
  const opened=observeHostIO(()=>openSync(path,constants.O_RDWR|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0)));
  if(!opened.ok)return 0;
  const pfd=opened.value;
  const stObs=observeHostIO(()=>fstatSync(pfd,{bigint:true}));
  if(!stObs.ok||!stObs.value.isFile()||stObs.value.nlink!==1n||fileIdentity(stObs.value)!==identity||stObs.value.size!==BigInt(expected.length)){
   observeHostIO(()=>closeSync(pfd));
   return 0;
  }
  const next=encode(epoch,digest);
  const written=observeHostIO(()=>writeSync(pfd,next,0,size,0));
  const synced=written.ok&&written.value===size?observeHostIO(()=>fsyncSync(pfd)):unavailableIO;
  const closedFd=observeHostIO(()=>closeSync(pfd));
  if(!written.ok||written.value!==size||!synced.ok||!closedFd.ok)return 0;
  const saved=inspect(size);
  if(saved.evidence!==1)return saved.evidence;
  if(!next.equals(saved.bytes))return -1;
  expected=next;
  return 1;
 }
 return Object.freeze({load,check,publish});
}

function pairProof(db,store,external){
 const queries=[
  db.prepare("SELECT json_array(epoch,cap,slots) AS row FROM main.controller WHERE id=1"),
  db.prepare("SELECT json_array(epoch,store,journal_state) AS row FROM issuer.head WHERE id=1"),
  db.prepare(`SELECT json_array(epoch,allocation,path,identity,count,digest,content,bytes) AS row
   FROM issuer.anchors ORDER BY epoch,allocation LIMIT 4097`)
 ];
 // Preserve the owner-pair-v1 bytes, including the empty list. Aggregate only
 // the six integers per charge, in primary-key order. The extra row detects
 // overflow without materialising a JS object for each historical charge.
 const charges=db.prepare(`SELECT count(*) AS n, CASE count(*) WHEN 0 THEN ''
  ELSE group_concat(line,char(10) ORDER BY epoch,allocation,generation) END AS body
  FROM (SELECT epoch,allocation,generation,CASE
   WHEN typeof(epoch)='integer' AND typeof(allocation)='integer' AND typeof(generation)='integer'
    AND typeof(bytes)='integer' AND typeof(cost)='integer' AND typeof(state)='integer'
   THEN json_array(epoch,allocation,generation,bytes,cost,state) ELSE 'UNKNOWN' END AS line
   FROM main.charges ORDER BY epoch,allocation,generation LIMIT 4097)`);
 const current=db.prepare(`SELECT m.digest AS budget,i.digest AS issuer
  FROM main.ledger_proof m,issuer.ledger_proof i WHERE m.id=1 AND i.id=1`);
 const saveMain=db.prepare("UPDATE main.ledger_proof SET digest=? WHERE id=1");
 const saveIssuer=db.prepare("UPDATE issuer.ledger_proof SET digest=? WHERE id=1");
 function digest(){
  const h=createHash("sha256").update(JSON.stringify(["owner-pair-v1",store,external]));
  for(const [i,query] of queries.entries()){
   const rows=query.all();
   if(rows.length>MAX||(i<2&&rows.length!==1))return "";
   h.update("\n"+i+"/"+rows.length);
   for(const {row} of rows)h.update("\n"+row);
  }
  const batch=charges.get();
  if(!batch||!Number.isSafeInteger(batch.n)||batch.n<0||batch.n>MAX||typeof batch.body!=="string")return "";
  // Six signed 64-bit decimal integers plus brackets, commas and separator.
  if(batch.body.length>batch.n*128||(batch.n===0)!==(batch.body==="")||batch.body.includes("UNKNOWN"))return "";
  h.update("\n3/"+batch.n);
  if(batch.n===0)return h.digest("hex");
  return h.update("\n").update(batch.body).digest("hex");
 }
 let staged="";
 function observe(expected=""){
  const proof=current.get();
  if(!proof||![proof.budget,proof.issuer].every(isSha256Hex))return 0;
  const observed=digest();
  if(observed==="")return 0;
  const continuity=expected===""?1:sameSha256Hex(observed,expected);
  return witness.gate.ownerWitnessK3(1,sameSha256Hex(proof.budget,proof.issuer),continuity,
   sameSha256Hex(proof.issuer,observed),sameSha256Hex(proof.budget,observed));
 }
 function persist(){
  if(db.isTransaction!==true)return -1;
  const next=digest();
  if(next===""||saveMain.run(next).changes!==1||saveIssuer.run(next).changes!==1)return -1;
  staged=next;
  return witness.gate.ownerWitnessExit(observe());
 }
 function compare(mark,epoch){
  if(!mark||!isSha256Hex(mark.digest))return 0;
  const bound=ownerPolicy.gate.k3LifeM16Epoch(epoch,mark.epoch,1);
  return witness.gate.ownerWitnessK3(1,bound,observe(mark.digest),1,1);
 }
 function commit(epoch,record){
  if(db.isTransaction!==true||staged==="")return 0;
  const mark=Object.freeze({epoch,digest:staged});
  const saved=record.publish(epoch,staged);
  if(witness.gate.ownerWitnessExit(saved)!==1)return saved;
  db.exec("COMMIT");
  committedPairs.set(store,mark);
  staged="";
  return 1;
 }
 return Object.freeze({observe,persist,compare,commit});
}

function newAnchor(db,epoch,allocation,path,identity) {
 const write=db.prepare(`INSERT INTO issuer.anchors
  SELECT ?,?,?,?,0,?,?,0 WHERE (SELECT count(*) FROM issuer.anchors)<4096
  AND (SELECT epoch FROM issuer.head WHERE id=1)=?
  ON CONFLICT DO NOTHING`);
 if(write.run(epoch,allocation,path,identity,origin,hash(""),epoch).changes!==1)return false;
 return true;
}

// Read every registered journal under the paired database lock, including
// earlier epochs. A missing file must not mask a later confirmed mismatch.
function journalSetK3(db) {
 if(!journalPolicy.ready||!witness.ready)return 0;
 const rows=db.isTransaction===true?db.prepare("SELECT * FROM issuer.anchors ORDER BY epoch,allocation LIMIT 4097").all():[];
 const header=journalPolicy.gate.journalSetHeaderK3(db.isTransaction===true?1:0,rows.length);
 if(header!==1)return header;
 let total=0;
 for(const a of rows){
  if(!i32(a.bytes))return 0;
  const acc=journalPolicy.gate.journalSetAccumulateK3(total,a.bytes);
  if(acc!==1)return acc;
  total+=a.bytes;
 }
 let evidence=1;
 for(const a of rows){
  evidence=journalPolicy.gate.journalSetCombineK3(evidence,verifyBytes(a));
  if(evidence===-1)return -1;
 }
 return evidence;
}

function connectJournal(db,epoch,status,commitChange,path,allocation,fd,remember,persistRefusal,noteLifecycle){
 if(status()!==1||!isAbsolute(path)||path.length>4096)return unbound;
 const info=metadata(path);
 const fdStat=observeHostIO(()=>fstatSync(fd,{bigint:true}));
 if(!info.ok||info.size!==0||!fdStat.ok||fileIdentity(fdStat.value)!==info.identity){
  persistRefusal(1,0,"JOURNAL_CREATE");
  return unbound;
 }
 if(!commitChange("SEALED",()=>newAnchor(db,epoch,allocation,path,info.identity)))return unbound;
 const get=db.prepare(`SELECT * FROM issuer.anchors WHERE epoch=? AND allocation=?
  AND epoch=(SELECT epoch FROM issuer.head WHERE id=1)`);
 // Separate transactions are deliberate. A crash during the append must leave
 // positive evidence of an unfinished operation even when no bytes changed.
 const mark=db.prepare(`UPDATE issuer.head SET journal_state='WRITING'
  WHERE id=1 AND epoch=? AND journal_state='SEALED'`);
 const seal=db.prepare(`UPDATE issuer.head SET journal_state='SEALED'
  WHERE id=1 AND epoch=? AND journal_state='WRITING'`);
 const update=db.prepare(`UPDATE issuer.anchors SET count=?,digest=?,content=?,bytes=?
  WHERE epoch=? AND allocation=? AND count=? AND digest=? AND content=? AND identity=?
  AND epoch=(SELECT epoch FROM issuer.head WHERE id=1 AND journal_state='WRITING')
  AND (SELECT sum(bytes) FROM issuer.anchors)+?<=8388608`);
 function begin(){
  if(status()!==1||db.isTransaction!==false){
   persistRefusal(2,0,"JOURNAL_BEGIN");
   return -1;
  }
  const marked=commitChange("SEALED",()=>{
   const r=observeHostIO(()=>mark.run(epoch));
   return r.ok&&r.value.changes===1;
  });
  if(!marked){
   persistRefusal(2,-1,"JOURNAL_BEGIN");
   return -1;
  }
  const st=witness.gate.ownerWitnessExit(status("WRITING"));
  if(st!==1)persistRefusal(2,-1,"JOURNAL_BEGIN_STATE");
  return st;
 }
 function verify(count,digest,phase="SEALED"){
  const available=status(phase);
  if(available!==1)return available;
  const rowObs=observeHostIO(()=>get.get(epoch,allocation));
  if(!rowObs.ok||!rowObs.value){
   persistRefusal(4,0,"JOURNAL_VERIFY_MISSING");
   return 0;
  }
  const a=rowObs.value;
  const binding=a.path===path&&a.identity===info.identity?1:-1;
  return witness.gate.ownerWitnessK3(1,binding,same(count,a.count),sameSha256Hex(digest,a.digest),remember(verifyBytes(a)));
 }
 function append(count,tail,b,digest){
  if(verify(count,tail,"WRITING")!==1||count>=MAX||b.length>512){
   persistRefusal(4,-1,"JOURNAL_VERIFY_PRE_APPEND");
   return -1;
  }
  const rowObs=observeHostIO(()=>get.get(epoch,allocation));
  if(!rowObs.ok||!rowObs.value){
   persistRefusal(4,0,"JOURNAL_VERIFY_ANCHOR");
   return -1;
  }
  const a=rowObs.value;
  const before=readJournal(path,info.identity,a.bytes);
  if(!before.ok||sameSha256Hex(hash(before.raw),a.content)!==1){
   persistRefusal(4,before.ok?-1:before.evidence,"JOURNAL_VERIFY_BEFORE");
   return -1;
  }
  const expected=hash(Buffer.concat([before.raw,b]));
  const written=observeHostIO(()=>writeSync(fd,b));
  if(!written.ok||written.value!==b.length){
   persistRefusal(2,0,"JOURNAL_WRITE");
   return -1;
  }
  noteLifecycle(2,1);
  if(!observeHostIO(()=>fsyncSync(fd)).ok){
   persistRefusal(3,0,"JOURNAL_SYNC");
   return -1;
  }
  noteLifecycle(3,1);
  const next=readJournal(path,info.identity,a.bytes+b.length);
  if(!next.ok||sameSha256Hex(hash(next.raw),expected)!==1){
   persistRefusal(4,next.ok?-1:next.evidence,"JOURNAL_VERIFY_AFTER");
   return -1;
  }
  const save=()=>{
   const r=observeHostIO(()=>update.run(count+1,digest,expected,next.raw.length,epoch,allocation,count,tail,a.content,info.identity,b.length));
   return r.ok&&r.value.changes===1;
  };
  if(!commitChange("WRITING",save)){
   persistRefusal(4,-1,"JOURNAL_ANCHOR_UPDATE");
   return -1;
  }
  if(witness.gate.ownerWitnessExit(verify(count+1,digest,"WRITING"))!==1){
   persistRefusal(4,-1,"JOURNAL_VERIFY_SEAL");
   return -1;
  }
  const sealed=commitChange("WRITING",()=>{
   const r=observeHostIO(()=>seal.run(epoch));
   return r.ok&&r.value.changes===1;
  });
  if(!sealed){
   persistRefusal(4,-1,"JOURNAL_SEAL");
   return -1;
  }
  return witness.gate.ownerWitnessExit(status());
 }
 return Object.freeze({begin,verify,append});
}
const unbound=Object.freeze({begin:()=>-1,verify:()=>0,append:()=>-1});

const schema=`
 CREATE TABLE controller(id INTEGER PRIMARY KEY CHECK(id=1), epoch INTEGER CHECK(typeof(epoch)='integer'),
   cap INTEGER CHECK(typeof(cap)='integer'), slots INTEGER CHECK(typeof(slots)='integer')) STRICT;
 CREATE TABLE charges(epoch INTEGER CHECK(typeof(epoch)='integer'), allocation INTEGER CHECK(typeof(allocation)='integer'), generation INTEGER CHECK(typeof(generation)='integer'),
   bytes INTEGER CHECK(typeof(bytes)='integer') CHECK(bytes BETWEEN 1 AND 67108864),
   cost INTEGER CHECK(typeof(cost)='integer') CHECK(cost BETWEEN 4096 AND 67108864 AND cost%4096=0),
   state INTEGER CHECK(typeof(state)='integer') CHECK(state BETWEEN 1 AND 5),
   PRIMARY KEY(epoch,allocation,generation)) STRICT;
 CREATE VIEW totals AS SELECT sum(cost) AS used, sum(n) AS active FROM
   (SELECT 0 AS cost,0 AS n UNION ALL SELECT cost,1 FROM charges WHERE state<>5);`;

// Row evidence alone cannot establish how a persisted view totals charges.
// Compare each declared object with this writer's DDL, including the view.
// SQLite generates its own implicit indexes without a SQL declaration.
function layoutReader(db,scope,definitions){
 const expected=definitions.split(";").map(s=>s.trim()).filter(s=>s.length>0)
  .map(s=>s.replace("CREATE TABLE "+scope+".","CREATE TABLE "))
  .map(sql=>{
   const [,type,name]=/^CREATE (TABLE|VIEW) (\w+)/.exec(sql);
   return {type:type.toLowerCase(),name,sql};
  });
 const query=db.prepare(`SELECT type,name,tbl_name,substr(sql,1,2049) AS body
  FROM ${scope}.sqlite_schema WHERE typeof(sql)='text' LIMIT 5`);
 return ()=>{
  const rows=query.all();
  const actual=new Map(rows.map(row=>[row.name,row]));
  const present=expected.every(item=>actual.has(item.name));
  const changed=expected.some(item=>{
   if(!actual.has(item.name))return false;
   const row=actual.get(item.name);
   return row.type!==item.type||row.tbl_name!==item.name||row.body!==item.sql;
  });
  if(changed||rows.length>expected.length)return -1;
  if(!present)return 0;
  return 1;
 };
}
function layoutWitness(db){
 const [budgetProof,issuerProof]=proofSchema.split(";");
 const budget=layoutReader(db,"main",schema+budgetProof);
 const issuer=layoutReader(db,"issuer",externalSchema+issuerProof);
 return ()=>witness.gate.ownerWitnessK3(1,budget(),issuer(),1,1);
}

// Compute live capacity from charged rows in the controller's own statement.
const chargedTotals="(SELECT coalesce(sum(cost),0) AS used,count(*) AS active FROM main.charges WHERE state<>5)";

// Bootstrap alone accepts an empty, newly created file. Repeat the same
// storage checks before trusting either live identity.
function ledgerFile(name,creating){
 const stObs=observeHostIO(()=>lstatSync(name,{bigint:true,throwIfNoEntry:false}));
 if(!stObs.ok)return {evidence:0};
 const st=stObs.value;
 if(!ledgerFilePolicy.ready)return {evidence:0};
 const present=st!==undefined&&st!==null;
 const isFile=present&&st.isFile()?1:0;
 const nlinkOne=present&&st.nlink===1n?1:0;
 const inoNonzero=present&&st.ino!==0n?1:0;
 const sizeWithinCap=present&&st.size<=16777216n?1:0;
 const sizeEmpty=present&&st.size===0n?1:0;
 const creatingFlag=creating===true?1:0;
 const isLinux=process.platform==="linux"?1:0;
 const uidMatches=present&&isLinux===1&&typeof process.getuid==="function"&&st.uid===BigInt(process.getuid())?1:0;
 const mode0600=present&&(st.mode&0o7777n)===0o600n?1:0;
 if(ledgerFilePolicy.gate.ledgerFileEvidenceK3(isFile,nlinkOne,inoNonzero,sizeWithinCap,sizeEmpty,creatingFlag,isLinux,uidMatches,mode0600)!==1)return {evidence:0};
 return {evidence:1,identity:fileIdentity(st)};
}

function ledgerBinding(name,expected){
 const file=ledgerFile(name,false);
 if(file.evidence!==1)return 0;
 return same(file.identity,expected);
}

// One bounded witness per budget file identity for this loaded module.
// Never evict on close. Losing the module loses this additional evidence.
const committedPairs=new Map();
const pairRoom=()=>ownerPolicy.gate.k3LifeM18Consumed(committedPairs.size+1,MAX,1);

// One boot per epoch. Reopening needs the prior epoch and never creates a
// missing store. A replacement boot fences the prior controller atomically.
function openLedger(file,profile,previous) {
 let opened=Object.freeze({ok:false});
 const result=observeHostIO(()=>openLedgerObserved(file,profile,previous,db=>{
  opened=Object.freeze({ok:true,value:db});
 }));
 if(result.ok)return result.value;
 // A failed startup never returns a usable ledger. Closing a SQLite
 // connection releases its transaction. Preserve files for inspection.
 if(opened.ok)observeHostIO(()=>opened.value.close());
 return inactive;
}
function openLedgerObserved(file,profile,previous,observeOpened) {
 const values=profileValues(profile);
 if(!policy.ready||!witness.ready||values.length!==7||!i32(previous)||previous>=2147483646
    ||typeof file!=="string"||!isAbsolute(file))return inactive;
 const [page,cap,applicable,outside,slots,measured,expires]=values;
 const {gate}=policy;
 const withinWindow=controllerWindow(expires,previous+1);
 if(!withinWindow()||gate.ownerProfileK3(page,cap,applicable,outside,slots,measured)!==1)return inactive;
 const restartGate=previous===0?evaluateRestartRefusal(file):combinedRestart(file,true);
 if(restartGate.exit!==1){
  const refusedRestart=refuse("RESTART_REFUSED","HELD",restartGate.evidence);
  return Object.freeze({...inactive,inspect:()=>refusedRestart,lastJournalOutcome:()=>restartGate});
 }
 const issuer=file+".issuer",checkpoint=file+".recovery";
 function createEmpty(target){
  const opened=observeHostIO(()=>openSync(target,"wx",0o600));
  if(!opened.ok)return false;
  return observeHostIO(()=>closeSync(opened.value)).ok;
 }
 if(previous===0){
  if(pairRoom()!==1||existsSync(file)||existsSync(issuer)||existsSync(checkpoint)||existsSync(intentPath(file)))return inactive;
  if(!createEmpty(checkpoint)||!createEmpty(issuer)||!createEmpty(file))return inactive;
 }
 const budgetFile=ledgerFile(file,previous===0),issuerFile=ledgerFile(issuer,previous===0);
 if(budgetFile.evidence!==1||issuerFile.evidence!==1)return inactive;
 const recordFile=ledgerFile(checkpoint,previous===0);
 if(recordFile.evidence!==1)return inactive;
 const store=budgetFile.identity,external=issuerFile.identity;
 if(previous===0){
  const createdIntent=writeIntent(file,null,{state:1,epoch:0,sequence:0,stage:1,store,issuer:external},true);
  if(createdIntent!==1)return inactive;
 }
 const record=restartRecord(checkpoint,recordFile.identity,store,external);
 const known=committedPairs.get(store);
 if(!known&&pairRoom()!==1)return inactive;
 if(known&&previous===0)return inactive;
 const db=new DatabaseSync(file,{timeout:2000,enableDoubleQuotedStringLiterals:false,allowExtension:false});
 observeOpened(db);
 db.prepare("ATTACH DATABASE ? AS issuer").run(issuer);
 db.exec("PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA issuer.synchronous=FULL; BEGIN IMMEDIATE;");
 function abort(evidence=0){
  db.exec("ROLLBACK");
  db.close();
  if(evidence!==-1)return inactive;
  const denied=refuse("DIVERGENCE","HELD",-1);
  return Object.freeze({...inactive,inspect:()=>denied});
 }
 if(previous===0){
  db.exec(schema+externalSchema+proofSchema);
  db.prepare("INSERT INTO issuer.head VALUES(1,0,?,'SEALED')").run(store);
  db.prepare("INSERT INTO controller VALUES(1,0,?,?)").run(cap,slots);
  db.exec("INSERT INTO main.ledger_proof VALUES(1,''); INSERT INTO issuer.ledger_proof VALUES(1,'');");
 }
 // No automatic bootstrap from legacy files. Check the pair before following
 // any recorded journal path or advancing either epoch.
 const checkLayout=layoutWitness(db);
 const layout=checkLayout();
 if(witness.gate.ownerWitnessExit(layout)!==1)return abort(layout);
 if(!pairFormat(db))return abort();
 const head=db.prepare("SELECT * FROM issuer.head WHERE id=1").get();
 if(head?.journal_state!=="SEALED"||!i32(head.epoch)||head.store!==store)return abort();
 const proof=pairProof(db,store,external);
 if(previous===0&&proof.persist()!==1)return abort();
 // A different process can advance the epoch. Even then, all normal
 // predecessor, pair and journal checks still apply under the lock.
 function onOpen(){
  if(!known)return proof.observe();
  if(ownerPolicy.gate.k3LifeGeneration(known.epoch,head.epoch,1)===1)return proof.observe();
  return proof.compare(known,head.epoch);
 }
 const paired=onOpen();
 if(witness.gate.ownerWitnessExit(paired)!==1)return abort(paired);
 const valid=witness.gate.ownerEpochK3(previous,head.epoch,1);
 if(valid!==1)return abort(valid);
 // Recheck durable refusal and intent while holding the database write lock.
 const lockedIntent=readIntent(file);
 const lockedMarker=evaluateRestartRefusal(file);
 const lockedAdmission=hostGate("hostFailureAdmissionK3",1,1,1,1,1,1,strictK3(lockedMarker.evidence),
  lockedIntent.integrity,lockedIntent.state,intentBinding(lockedIntent,store,external));
 if(lockedAdmission!==1){
  if(previous===0)return abort(lockedAdmission);
  db.exec("ROLLBACK");
  db.close();
  const binding=intentBinding(lockedIntent,store,external);
  const intentReason=lockedIntent.integrity===1&&binding!==1?"INTENT_BINDING_MISMATCH":lockedIntent.reason;
  const reason=lockedMarker.exit!==1?lockedMarker.reason:intentReason;
  const refusedRestart=refuse("RESTART_REFUSED","HELD",lockedAdmission);
  const outcome=Object.freeze({...lockedMarker,evidence:lockedAdmission,exit:-1,reason,
   intentState:lockedIntent.state,intentIntegrity:lockedIntent.integrity,
   intentDigest:lockedIntent.digest,intentReason});
  return Object.freeze({...inactive,inspect:()=>refusedRestart,lastJournalOutcome:()=>outcome});
 }
 // Never follow journal paths from a restored pair before checking
 // the protected predecessor. Bootstrap has no previous epoch to load.
 if(previous!==0){
  const saved=record.load();
  const epochProof=recovery.gate.recoveryEpochEvidence(head.epoch,saved.epoch);
  const content=saved.digest===""?0:proof.observe(saved.digest);
  const bound=witness.gate.ownerWitnessK3(1,saved.binding,epochProof,content,paired);
  if(witness.gate.ownerWitnessExit(bound)!==1)return abort(bound);
  const openJournals=journalSetK3(db);
  if(openJournals===-1){
   markIntentRefusal(file,head.epoch,4,-1);
   writeRefusalMarker(file,4,-1,head.epoch,"JOURNAL_WAL_TAMPER",1,"");
  }
  const measured=[head.epoch,saved.epoch,saved.binding,content,openJournals,paired,
   same(head.journal_state,"SEALED"),equal(db.isTransaction,true),equal(withinWindow(),true)];
  if(recovery.gate.recoveryExit(...measured,valid)!==1)return abort(recovery.gate.recoveryK3(...measured));
 }
 if(previous===0){
  const journals=journalSetK3(db);
  if(witness.gate.ownerWitnessExit(journals)!==1)return abort(journals);
 }
 if(!withinWindow())return abort();
 const epoch=head.epoch+1;
 const fenced=db.prepare("UPDATE controller SET epoch=? WHERE id=1 AND epoch=? AND cap=? AND slots=?")
  .run(epoch,previous,cap,slots);
 if(fenced.changes!==1||db.prepare("UPDATE issuer.head SET epoch=? WHERE id=1 AND epoch=?")
    .run(epoch,previous).changes!==1)return abort();
 // Slice 14: the lifecycle gate decides every charge on restart.
 const restartRows=db.prepare("SELECT epoch,allocation,generation,state FROM main.charges").all();
 const restartUpdate=db.prepare("UPDATE main.charges SET state=? WHERE epoch=? AND allocation=? AND generation=? AND state=?");
 for(const row of restartRows){
  const next=allocationLifecycleCall("allocationLifecycleRestart",row.state,1);
  if(next!==4&&next!==5)return abort(-1);
  if(next!==row.state&&restartUpdate.run(next,row.epoch,row.allocation,row.generation,row.state).changes!==1)return abort(-1);
 }
 if(proof.persist()!==1)return abort();
 const sealed=journalSetK3(db);
 if(witness.gate.ownerWitnessExit(sealed)!==1)return abort(sealed);
 if(!withinWindow())return abort();
 const issued=proof.commit(epoch,record);
 if(witness.gate.ownerWitnessExit(issued)!==1)return abort(issued);
 const totals=db.prepare(`SELECT used,active,(SELECT count(*) FROM charges) AS issued,
  (SELECT count(*) FROM charges WHERE state=4) AS quarantined
  FROM ${chargedTotals},controller WHERE id=1 AND epoch=? AND cap=? AND slots=?`);
 // A new generation or epoch does not clear an unsettled allocation.
 // Only a verified release (state 5) removes a row from the observation.
 const outstanding=db.prepare(`SELECT count(*) AS leases FROM
  (SELECT 1 FROM main.charges WHERE allocation=? AND state<>5 LIMIT 4097)`);
 function leaseEvidence(allocation){
  if(db.isTransaction!==true)return 0;
  const row=outstanding.get(allocation);
  if(!row||!i32(row.leases)||row.leases>MAX)return 0;
  return ownerPolicy.gate.k3LifeM09Lease(row.leases,1);
 }
 // Under the debit lock, every persisted ticket still occupies one history
 // record, including cancelled and quarantined tickets. The new record must
 // also fit. The separate page debit checks the requested mapping.
 const history=db.prepare("SELECT count(*) AS issued FROM main.charges");
 function historyEvidence(quote){
  if(db.isTransaction!==true)return 0;
  const row=history.get();
  if(!row||!i32(row.issued)||row.issued>MAX)return 0;
  const life=ownerPolicy.gate;
  const room=life.k3LifeM08Retention(quote.used,row.issued+1,cap,MAX,1);
  if(row.issued!==quote.issued)return life.k3LifeAnd(room,0);
  return room;
 }
 const insert=db.prepare(`INSERT INTO charges SELECT ?,?,?,?,?,1 FROM controller,${chargedTotals}
  WHERE id=1 AND epoch=? AND cap=? AND slots=? AND used=? AND active=?
  AND (SELECT count(*) FROM charges)<4096 ON CONFLICT(epoch,allocation,generation) DO NOTHING`);
 const change=db.prepare(`UPDATE charges SET state=? WHERE epoch=? AND allocation=? AND generation=?
  AND bytes=? AND cost=? AND state=? AND epoch=(SELECT epoch FROM controller WHERE id=1)`);
 const tickets=new WeakMap();
 let closed=false;
 // A failed storage witness fences every endpoint, including cancellation.
 // Only a new boot can validate the pair again and quarantine pending charges.
 let stopped=false,storeEvidence=0;
 function observePair(phase){
  const files=witness.gate.ownerWitnessK3(1,ledgerBinding(file,store),ledgerBinding(issuer,external),1,1);
  if(witness.gate.ownerWitnessExit(files)!==1)return files;
  const observedLayout=checkLayout();
  if(witness.gate.ownerWitnessExit(observedLayout)!==1)return observedLayout;
  const observed=db.prepare("SELECT * FROM issuer.head WHERE id=1").get();
  if(observed?.epoch!==epoch||observed.journal_state!==phase)return 0;
  if(observed.store!==store)return -1;
  const charged=proof.compare(committedPairs.get(store),epoch);
  return witness.gate.ownerWitnessK3(1,charged,record.check(),1,1);
 }
 function status(phase="SEALED"){
  if(closed)return 0;
  if(stopped)return storeEvidence;
  const observation=observePair(phase);
  if(witness.gate.ownerWitnessExit(observation)===1)return 1;
  storeEvidence=observation;
  stopped=true;
  return storeEvidence;
 }
 let lockdown=false,lastJournal=restartGate;
 function storageRefusal(){
  if(lockdown)return refuse("LOCKDOWN","HELD",-1);
  if(storeEvidence===-1)return refuse("DIVERGENCE","HELD",-1);
  return refuse("UNVERIFIED","HELD",0);
 }
 // Remember refusals only. A restored path cannot revive this session.
 // A clean observation never substitutes for the next full read.
 let held=false,refusal=0;
 let intentDepth=0,durableRefusal=false,scopeFailed=false;
 let armedDigest="";
 const intentIdentity=lockedIntent.identity;
 const lifecycle=new Map();
 function noteLifecycle(stageCode,observed){
  const out=lifecycleOutcome(stageCode,observed);
  if(stageCode>=1&&stageCode<=5){
   const prior=lifecycle.get(stageCode);
   // A recorded lifecycle failure remains visible for this controller.
   if(!prior||prior.evidence===1)lifecycle.set(stageCode,out);
   else if(prior.evidence===0&&out.evidence===-1)lifecycle.set(stageCode,out);
  }
  return out;
 }
 function lifecycleSnapshot(){
  const result={};
  for(let stage=1;stage<=5;stage++){
   result[JOURNAL_STAGES[stage]]=lifecycle.get(stage)??Object.freeze({
    stage:JOURNAL_STAGES[stage],stageCode:stage,evidence:0,exit:-1,
    reasonCode:stage*10+2,reason:JOURNAL_STAGES[stage]+"_NOT_OBSERVED"});
  }
  return Object.freeze(result);
 }
 function lifecycleEvidence(){
  let result=1;
  for(const out of lifecycle.values())result=hostGate("hostFailureCombineK3",result,out.evidence);
  return result;
 }
 function currentIntent(){
  const it=readIntent(file);
  if(it.integrity!==1)return it;
  const binding=it.identity===intentIdentity?intentBinding(it,store,external):-1;
  return binding===1?it:Object.freeze({...it,binding:-1});
 }
 function intentLiveEvidence(){
  const it=currentIntent();
  if(intentDepth>0){
   if(it.integrity===1&&it.binding===1&&it.state===2&&it.digest===armedDigest&&!durableRefusal)return 1;
   if(it.integrity===-1||it.binding===-1||it.state===4)return -1;
   return 0;
  }
  return hostGate("hostFailureIntentK3",it.integrity,it.state,it.binding);
 }
 function controllerEpoch(){
  if(closed)return 0;
  const observed=observeHostIO(()=>db.prepare("SELECT epoch FROM issuer.head WHERE id=1").get());
  if(!observed.ok||!observed.value)return 0;
  return observed.value.epoch===epoch?1:-1;
 }
 function durableScope(stage,operation,fallback,cleanup=false,allowClosed=false){
  if(intentDepth>0){
   if(durableRefusal&&!cleanup)return fallback();
   return operation();
  }
  if(durableRefusal){
   if(cleanup)return operation();
   return fallback();
  }
  // A fenced controller cannot arm or clear the successor's intent.
  const current=controllerEpoch();
  if(current!==1&&!(allowClosed&&closed)){
   // Preserve the existing refusal response without granting any new effect.
   return staleOperation(operation,fallback,cleanup);
  }
  const before=currentIntent();
  const arm=hostGate("hostFailureArmK3",before.integrity,before.state,before.binding);
  if(arm!==1){
   if(cleanup)return operation();
   return fallback();
  }
  const armed=intentTransition(file,before,2,epoch,stage);
  if(armed!==1){
   stopped=true;storeEvidence=armed===-1?-1:0;
   return fallback();
  }
  const active=currentIntent();
  if(active.integrity!==1||active.binding!==1||active.state!==2){
   stopped=true;storeEvidence=0;
   return fallback();
  }
  armedDigest=active.digest;
  intentDepth=1;scopeFailed=false;
  const result=observeHostIO(operation);
  intentDepth=0;
  if(!result.ok){
   stopped=true;ioFailed=true;storeEvidence=0;
   return fallback();
  }
  if(durableRefusal||scopeFailed)return result.value;
  const after=currentIntent();
  const completed=after.integrity===1&&after.digest===armedDigest?1:0;
  const clear=hostGate("hostFailureClearK3",after.integrity,after.state,after.binding,completed,1);
  const cleared=clear===1?intentTransition(file,after,1,epoch,stage):clear;
  armedDigest="";
  if(cleared!==1){
   stopped=true;storeEvidence=cleared===-1?-1:0;
   return fallback();
  }
  return result.value;
 }
 function staleOperation(operation,fallback,cleanup){
  // A fenced controller may only report the refusal produced by its existing
  // epoch checks. It must not write a journal or clear a successor's intent.
  if(controllerEpoch()!==-1)return fallback();
  return operation();
 }
 function persistRefusal(stageCode,evidence,reason){
  const needGate=journalPolicy.ready?journalPolicy.gate.journalRefusalGateK3(stageCode,evidence):-1;
  if(needGate===1){
   lastJournal=journalStageOutcome(stageCode,1,"OK",false,lockdown);
   return lastJournal;
  }
  durableRefusal=true;
  noteLifecycle(stageCode,evidence);
  const refusalStage=Number.isInteger(stageCode)&&stageCode>=1&&stageCode<=7?stageCode:6;
  const intentRecorded=markIntentRefusal(file,epoch,refusalStage,strictK3(evidence));
  const w=writeRefusalMarker(file,stageCode,evidence,epoch,reason,1,"");
  const combined=journalPolicy.ready?journalPolicy.gate.journalRefusalPersistenceK3(evidence,w.persistObserved,w.markerVerified):-1;
  refusal=held?witness.gate.ownerWitnessK3(1,refusal,combined,1,1):combined;
  held=true;
  if(w.lockdown||intentRecorded!==1){
   lockdown=true;
   stopped=true;
   storeEvidence=-1;
   refusal=-1;
   lastJournal=journalStageOutcome(6,w.persistObserved===-1?-1:0,"REFUSAL_PERSIST_LOCKDOWN",false,true);
   return lastJournal;
  }
  lastJournal=journalStageOutcome(stageCode,combined,reason,true,false);
  return lastJournal;
 }
 function remember(observed){
  if(witness.gate.ownerWitnessExit(observed)===1)return 1;
  refusal=held?witness.gate.ownerWitnessK3(1,refusal,observed,1,1):observed;
  held=true;
  if(observed===-1)persistRefusal(4,-1,"JOURNAL_VERIFY");
  return refusal;
 }
 function group(){
  const observed=remember(journalSetK3(db));
  if(held)return refusal;
  return observed;
 }
 function beforeDispatch(){
  if(closed||stopped||lockdown||db.isTransaction!==false)return 0;
  if(!observeHostIO(()=>{db.exec("BEGIN IMMEDIATE");}).ok)return 0;
  const paired=status();
  const observed=paired===1?group():paired;
  const intent=intentLiveEvidence();
  observeHostIO(()=>db.exec("ROLLBACK"));
  return hostGate("hostFailureCombineK3",strictK3(observed),intent);
 }
 // Lock both stores and recheck their evidence before changing either one.
 // Never save a digest over an already divergent pair.
 function commitChange(phase,mutate,needsWindow=true){
  if(closed||stopped||lockdown||db.isTransaction!==false)return false;
  if(!observeHostIO(()=>{db.exec("BEGIN IMMEDIATE");}).ok)return false;
  // Check the proposed anchors after a legitimate append and before commit.
  // Only quarantine and untouched cancellation may bypass this last check.
  if(status(phase)!==1||(needsWindow!==false&&intentLiveEvidence()!==1)||mutate()!==true||proof.persist()!==1||
     (needsWindow!==false&&(group()!==1||!withinWindow()))){
   observeHostIO(()=>db.exec("ROLLBACK"));
   return false;
  }
  const saved=proof.commit(epoch,record);
  if(witness.gate.ownerWitnessExit(saved)===1)return true;
  observeHostIO(()=>db.exec("ROLLBACK"));
  stopped=true;
  storeEvidence=saved;
  return false;
 }
 const fresh=()=>!lockdown&&status()===1&&withinWindow();
 function bind(path,claimed,allocation,fd){
  if(!fresh()||claimed!==epoch)return unbound;
  return connectJournal(db,epoch,status,commitChange,path,allocation,fd,remember,persistRefusal,noteLifecycle);
 }
 function inspect(){
  const observed=status();
  if(stopped)return storageRefusal();
  if(observed!==1)return unknown;
  const s=totals.get(epoch,cap,slots);
  if(!s||!Object.values(s).every(i32)||s.issued>4096||s.active>slots||s.used>cap
     ||s.used%page!==0||s.active*page>s.used||s.quarantined>s.active)return unknown;
  return Object.freeze({...s,epoch,exit:1});
 }
 // Synchronous policy evaluation followed by a conditional insert. Changed
 // totals or epoch invalidate the quote. Only a durable insert issues a ticket.
 // Logical payload charges are disjoint only when every persisted charge row
 // has its own (epoch, allocation, generation) identity. A failed observation
 // is UNKNOWN. A duplicated identity is DENY. This proves nothing about
 // physical resources, which still need their own measured evidence.
 function disjointnessEvidence(){
  const observed=observeHostIO(()=>db.prepare(`SELECT count(*) AS rows,
   (SELECT count(*) FROM (SELECT DISTINCT epoch,allocation,generation FROM main.charges)) AS identities
   FROM main.charges`).get());
  if(!observed.ok)return 0;
  const row=observed.value;
  if(!row||!i32(row.rows)||!i32(row.identities)||row.rows<0||row.identities<0)return 0;
  if(row.identities>row.rows)return 0;
  if(row.identities<row.rows)return -1;
  return 1;
 }
 function reserve(o,assess,current) {
  if(!i32(o.bytes)||o.bytes<1||o.bytes>2147479552||o.owner!==epoch)return unknown;
  if(!fresh())return stopped?storageRefusal():unknown;
  const s=inspect();
  if(s.exit!==1)return s;
  const chunk=gate.ownerPageCharge(o.bytes,page);
  const disjoint=disjointnessEvidence();
  const debit=gate.ownerDebitK3(o.bytes,page,s.used,cap,s.active,slots,measured,disjoint);
  const memory=assess({chunk,used:s.used,ceiling:cap,active:s.active,chunks:slots});
  if(!fresh())return stopped?storageRefusal():unknown;
  const id=[epoch,o.allocation,o.generation,o.bytes,chunk];
  const assessed=gate.k3MemAnd(memory,debit);
  let decision=0;
  function debitOnce(){
   if(!fresh())return false;
   // M09 in ownerAdmissionK3 still checks the declaration. A second M09
   // check uses the protected rows under the same lock as this insert.
   const actual=leaseEvidence(o.allocation);
   const checked=ownerPolicy.gate.k3LifeAnd(assessed,actual);
   decision=ownerPolicy.gate.k3LifeAnd(checked,historyEvidence(s));
   if(witness.gate.ownerWitnessExit(decision)!==1)return false;
   const lifecyclePages=allocationLifecycleCall("allocationLifecyclePages",o.bytes,page);
   const lifecycleBinding=allocationLifecycleCall("allocationLifecycleBindK3",o.owner,o.allocation,o.generation,epoch,o.allocation,o.generation);
   const lifecycleProof=lifecyclePages>0&&lifecyclePages*page===chunk?1:-1;
   const lifecycle=allocationLifecycleCall("allocationLifecycleTransitionK3",1,0,1,1,decision,lifecycleBinding,lifecycleProof);
   if(lifecycle!==1){decision=lifecycle===-1?-1:0;return false;}
   return insert.run(...id,epoch,cap,slots,s.used,s.active).changes===1;
  }
  if(!commitChange("SEALED",debitOnce)){
   if(stopped)return storageRefusal();
   if(held)return refuse("JOURNAL","NONE",refusal);
   if(!withinWindow())return unknown;
   if(decision!==1)return refuse("WITHHELD","NONE",decision);
   return refuse("CONFLICT","NONE",-1);
  }
  const ticket=Object.freeze({exit:1,memory:1,reason:"RESERVED",cleanup:"PENDING",charge:chunk});
  tickets.set(ticket,{id,args:[...id,s.used,cap,s.active,slots,measured],op:o.op,steps:o.steps,current});
  return ticket;
 }
 // A snapshot is valid at one instant under the ledger lock. Never
 // retain that lock during reference verification or reuse the verdict.
 const pendingRow=db.prepare(`SELECT epoch,allocation,generation FROM main.charges
  WHERE epoch=? AND allocation=? AND generation=? AND bytes=? AND cost=? AND state=1`);
 function readPending(entry){
  const paired=status();
  if(paired!==1)return paired;
  const journals=group();
  if(journals!==1)return journals;
  if(!entry.current()||!withinWindow())return 0;
  const [owner,allocation,generation]=entry.id;
  const row=pendingRow.get(...entry.id);
  if(!row)return -1;
  return ownerPolicy.gate.ownerIdentityK3(row.epoch,owner,row.allocation,allocation,
   row.generation,generation,1);
 }
 function reviewState(entry){
  if(closed||db.isTransaction!==false)return 0;
  db.exec("BEGIN IMMEDIATE");
  const observed=readPending(entry);
  db.exec("ROLLBACK");
  if(stopped)return storeEvidence;
  if(held)return refusal;
  return observed;
 }
 function beginReview(ticket){
  const entry=tickets.get(ticket);
  if(!entry)return missingReview;
  if(Object.hasOwn(entry,"review"))return Object.freeze({exit:-1,memory:-1});
  const memory=reviewState(entry);
  if(witness.gate.ownerWitnessExit(memory)!==1)return Object.freeze({exit:-1,memory});
  const [owner,allocation,generation,bytes]=entry.id;
  entry.review=Object.freeze({exit:1,owner,allocation,generation,bytes,steps:entry.steps,operation:entry.op});
  return entry.review;
 }
 function finishReview(ticket,observation){
  const entry=tickets.get(ticket);
  if(!entry||!entry.review||entry.review!==observation)return -1;
  entry.review=false;
  return reviewState(entry);
 }
 function transition(id,from,to,proof) {
  if(ownerPolicy.gate.ownerTransitionK3(from,to,proof)!==1)return false;
  // Check again after waiting for the write lock. A stale window must
  // still allow quarantine and cancellation of an untouched reservation.
  const cleanup=to===4||(from===1&&to===5);
  function move(){
   if(!cleanup&&!withinWindow())return false;
   if(allocationLifecycleCall("allocationLifecycleOwnerNext",from,to,proof)!==1)return false;
   const binding=allocationLifecycleCall("allocationLifecycleBindK3",id[0],id[1],id[2],epoch,id[1],id[2]);
   if(binding!==1)return false;
   return change.run(to,...id,from).changes===1;
  }
  return commitChange("SEALED",move,!cleanup);
 }
 function cancel(ticket){
  if(closed||!tickets.has(ticket))return unknown;
  const {id}=tickets.get(ticket);
  // Only state 1 is unissued. There is no native handle to release.
  if(gate.ownerRefundExit(1,1,1,0,0,1,1)!==1||!transition(id,1,5,1)){
   if(stopped)return storageRefusal();
   return refuse("STALE","HELD",-1);
  }
  tickets.delete(ticket);
  return Object.freeze({exit:1,reason:"UNISSUED",cleanup:"RELEASED"});
 }
 function quarantine(id,state,reason,evidence=0) {
  const observed=held?refusal:evidence;
  if(!transition(id,state,4,0)){
   if(stopped)return storageRefusal();
   return refuse("FENCED","HELD",observed);
  }
  if(held)return refuse("JOURNAL","QUARANTINED",observed);
  return refuse(reason,"QUARANTINED",observed);
 }
 function withholdCopy(ticket,residualBytes){
  if(closed||!tickets.has(ticket))return unknown;
  const {id}=tickets.get(ticket);
  // Withdraw the ticket even when the durable transition is fenced.
  tickets.delete(ticket);
  const life=ownerPolicy.gate;
  const residue=i32(residualBytes)?life.k3LifeM07Stuck(residualBytes,1):life.k3LifeM07Stuck(0,0);
  const custody=life.k3LifeAnd(residue,life.k3LifeM14Erase(0,0));
  const settled=quarantine(id,1,"CUSTODY",custody);
  // A missing storage observation must not erase a proved custody failure.
  return refuse(settled.reason,settled.cleanup,life.k3LifeAnd(custody,settled.memory));
 }
 function run(ticket,path,evidence){
  if(closed||!tickets.has(ticket))return unknown;
  if(!fresh())return stopped?storageRefusal():unknown;
  const {id,args,op,current}=tickets.get(ticket);
  const [owner,allocation,generation]=id;
  const {tokens,entitlement,permission}=authorityFor(evidence,{owner,allocation,generation,op});
  const pending=memory=>Object.freeze({exit:-1,reason:"AUTHORITY",cleanup:"PENDING",memory,entitlement,permission});
  if(tokens.length!==6||entitlement!==1||permission!==1)return pending(0);
  if(access.gate.memoryEffectExitK3(...tokens,1)!==1)return pending(0);
  const journals=beforeDispatch();
  if(stopped)return storageRefusal();
  const dispatchAdmission=callerAdmission(journals);
  if(dispatchAdmission!==1)return pending(dispatchAdmission);
  if(!current()||!withinWindow()){
   if(stopped)return storageRefusal();
   return pending(held?refusal:0);
  }
  // No qualified production memory backend is available. Verification workers
  // cannot release a production reservation. Keep the ticket unissued.
  return refuse("PLATFORM","PENDING");
 }
 function close(){
  if(closed)return -1;
  closed=true;
  const result=observeHostIO(()=>db.close());
  if(!result.ok){
   noteLifecycle(5,0);
   durableRefusal=true;
   markIntentRefusal(file,epoch,5,0);
   return -1;
  }
  return 1;
 }
 // An interrupted host operation may have changed durable state. Fence this
 // session and retain the charge. Never retry or issue a success receipt.
 let ioFailed=false;
 function observeOperation(operation,fallback){
  return (...args)=>{
   if(ioFailed||closed||lockdown)return lockdown&&fallback===unknown?storageRefusal():fallback;
   const result=observeHostIO(()=>operation(...args));
   if(result.ok)return result.value;
   stopped=true;
   ioFailed=true;
   storeEvidence=0;
   return fallback;
  };
 }
 function scopedCall(stage,operation,fallback,cleanup=false){
  return (...args)=>{
   if(ioFailed||closed||lockdown)return operation(...args);
   return durableScope(stage,()=>operation(...args),()=>stopped?storageFallback(fallback):fallback,cleanup);
  };
 }
 function storageFallback(fallback){
  return fallback===unknown?storageRefusal():fallback;
 }
 function callerAdmission(raw){
  const caller=strictK3(raw);
  if(closed||stopped||lockdown||ioFailed){
   const state=storeEvidence===-1||lockdown?-1:0;
   return hostGate("hostFailureCombineK3",caller,state);
  }
  const marker=evaluateRestartRefusal(file);
  const it=currentIntent();
  // Within this controller's own armed scope, the intent is expected to be
  // in flight. Evaluate it as clean only after verifying that exact intent.
  const own=intentDepth>0&&intentLiveEvidence()===1;
  return hostGate("hostFailureAdmissionK3",
   lifecycle.get(1)?.evidence??1,lifecycle.get(2)?.evidence??1,lifecycle.get(3)?.evidence??1,
   lifecycle.get(4)?.evidence??1,lifecycle.get(5)?.evidence??1,
   caller,strictK3(marker.evidence),it.integrity,own?1:it.state,it.binding);
 }
 return Object.freeze({
  bind:observeOperation(scopedCall(1,bind,unbound),unbound),inspect:observeOperation(inspect,unknown),
  reserve:observeOperation(scopedCall(4,reserve,unknown),unknown),
  cancel:observeOperation(scopedCall(4,cancel,unknown,true),unknown),
  run:observeOperation(scopedCall(4,run,unknown),unknown),close,
  beginReview:observeOperation(scopedCall(4,beginReview,missingReview),missingReview),
  finishReview:observeOperation(scopedCall(4,finishReview,0),0),
  withholdCopy:observeOperation(scopedCall(4,withholdCopy,unknown,true),unknown),
  persistRefusal,lastJournalOutcome:()=>lastJournal,
  scope:durableScope,noteLifecycle,journalLifecycle:lifecycleSnapshot,callerAdmission,
  failScope:()=>{scopeFailed=true;}
 });
}

// Open a full allocation lifecycle ledger whose every operation also requires
// fresh admission from this owner port. The production owner still does not
// dispatch its own reservations to an unqualified backend.
export async function openOwnerAllocationLifecycle(port,options){
 const refused=(k3,reason)=>Object.freeze({ok:false,k3,reason});
 const account=accessPorts.get(port);
 if(!account)return refused(-1,"owner-port-unknown");
 if(!options||typeof options!=="object"||isProxy(options)||Object.getPrototypeOf(options)!==Object.prototype)
  return refused(-1,"invalid-options");
 const descriptors=Object.getOwnPropertyDescriptors(options);
 if(Reflect.ownKeys(options).some(k=>typeof k!=="string"||!Object.hasOwn(descriptors[k],"value")))
  return refused(-1,"invalid-options");
 const copy=Object.fromEntries(Object.entries(descriptors).map(([k,d])=>[k,d.value]));
 const authorize=copy.authorize;
 if(typeof authorize!=="function"||isProxy(authorize))return refused(0,"owner-authority-unavailable");
 const loaded=await import(new URL("./allocation-lifecycle.mjs",import.meta.url).href).then(value=>({ok:true,value}),()=>({ok:false}));
 if(!loaded.ok)return refused(0,"lifecycle-unavailable");
 copy.authorize=operation=>{
  const raw=observeHostIO(()=>authorize(operation));
  const caller=raw.ok?strictK3(raw.value):0;
  const admitted=observeHostIO(()=>account.ledger.callerAdmission(caller));
  if(!admitted.ok)return 0;
  return allocationLifecycleCall("allocationLifecycleEvidenceK3",caller,strictK3(admitted.value));
 };
 return loaded.value.openAllocationLifecycle(copy);
}
