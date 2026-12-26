import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import * as ownerApi from "../../host/owner.mjs";

const ownerUrl = new URL("../../host/owner.mjs", import.meta.url);
const source = fs.readFileSync(ownerUrl, "utf8");
const keys = "owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good = [1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const profile = () => ({page:4096,cap:8192,applicable:8192,outside:0,slots:2,measured:1,expires:Date.now()+30000});
function request(changes = {}) {
  const data = Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")));
  const {chunk,used,ceiling,active,chunks,...rest}=data;
  return {...rest,bytes:chunk,...changes};
}
const acl = (changes={}) => ({owner:1,allocation:4,generation:2,op:0,grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,...changes});
const MARKER_OPEN = "const opened=observeHostIO(()=>openSync(markerPath,constants.O_WRONLY|constants.O_CREAT|constants.O_TRUNC|(constants.O_NOFOLLOW??0),0o600));";

function replaceOnce(text, before, after) {
  assert.equal(text.split(before).length, 2, "unique anchor: " + before);
  return text.replace(before, () => after);
}
let serial = 0;
async function patched(changes = []) {
  let text = source.replaceAll("import.meta.url", JSON.stringify(ownerUrl.href));
  for (const [before, after] of changes) text = replaceOnce(text, before, after);
  text += "\n// slice13 variant " + (++serial) + "\n";
  return import("data:text/javascript;base64," + Buffer.from(text).toString("base64"));
}
function fixture(t, api=ownerApi, create=true) {
  const dir=fs.mkdtempSync(join(tmpdir(),"owner-restart-intent-"));
  const f={dir,ledger:join(dir,"ledger"),journal:join(dir,"journal"),api,port:null,owner:null};
  f.port=api.createAccessPort(f.ledger,profile(),0);
  assert.equal(f.port.inspect().exit,1);
  if(create){
    f.owner=api.createOwner(f.journal,1,4,2,f.port);
    assert.equal(f.owner.handle().generation,2);
  }
  f.close=()=>{
    try{f.owner?.close();}catch{}
    try{f.port?.close();}catch{}
  };
  t?.after(()=>{
    f.close();
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  return f;
}
// A mismatched owner is refused and recorded as a journal entry without issuing a charge.
const journalRequest=()=>request({owner:2});
const intent=f=>JSON.parse(fs.readFileSync(f.ledger+".intent","utf8"));
function charges(f){
  const db=new DatabaseSync(f.ledger,{readOnly:true});
  try{return Number(db.prepare("SELECT count(*) AS n FROM charges").get().n);}
  finally{db.close();}
}
function assertBlocked(f,api=ownerApi,evidence=undefined){
  const p=api.createAccessPort(f.ledger,profile(),1);
  try{
    const seen=p.inspect();
    assert.equal(seen.exit,-1);
    assert.equal(seen.reason,"RESTART_REFUSED");
    if(evidence!==undefined)assert.equal(p.lastJournalOutcome().evidence,evidence);
    const o=api.createOwner(join(f.dir,"restart-"+Date.now()+"-"+Math.random()),2,5,1,p);
    assert.equal(o.handle().exit,-1);
    let effects=0;
    assert.equal(api.runOwnerCallerK3(p,1,()=>{effects++;}).exit,-1);
    assert.equal(effects,0);
  }finally{p.close();}
}
function tamper(f){
  assert.equal(f.owner.consume(journalRequest()),-1);
  assert.ok(fs.statSync(f.journal).size>0);
  const anchor=f.owner.anchor();
  const clean=fs.readFileSync(f.journal);
  fs.writeFileSync(f.journal,"TAMPERED");
  return {anchor,clean};
}


const failMarker=[MARKER_OPEN,'const opened=observeHostIO(()=>{throw Error("injected refusal-marker failure");});'];
const journalWrite="const written=observeHostIO(()=>writeSync(fd,b));";
const intentSync="const sy=observeHostIO(()=>fsyncSync(intentFd));";

function restartExit(f,api=ownerApi){
 const p=api.createAccessPort(f.ledger,profile(),1);
 try{return p.inspect().exit;}finally{p.close();}
}
function noEffect(f,api,...input){
 const raw=input.length?input[0]:1;
 let effects=0;
 const r=api.runOwnerCallerK3(f.port,raw,()=>{effects++;return 7;});
 assert.equal(r.exit,-1);
 assert.equal(effects,0);
 return r;
}
function refused(f,api){
 const {anchor,clean}=tamper(f);
 assert.equal(api.verifyJournal(f.journal,anchor),false);
 return clean;
}
function rewriteIntent(f,change,rehash=true){
 const v=intent(f);
 change(v);
 const body={schema:v.schema,state:v.state,epoch:v.epoch,sequence:v.sequence,stage:v.stage,store:v.store,issuer:v.issuer};
 const digest=rehash?createHash("sha256").update(JSON.stringify(body)).digest("hex"):v.digest;
 fs.writeFileSync(f.ledger+".intent",JSON.stringify({...body,digest}).padEnd(1023," ")+"\n");
}
function withHook(hook,fn){
 globalThis.__slice13Hook=hook;
 try{return fn();}finally{delete globalThis.__slice13Hook;}
}

// Each scenario first runs on the unmodified host. Only assertion failures kill mutants.
const hostMutants=[
 {
  name:"journal write proceeds without an armed intent",
  change:["const armed=intentTransition(file,before,2,epoch,stage);","const armed=intentTransition(file,before,1,epoch,stage);"],
  extra:[[journalWrite,"globalThis.__slice13Hook?.();"+journalWrite]],
  check(api,t){
   const f=fixture(t,api);
   let seen=null;
   withHook(()=>{seen=intent(f).state;},()=>assert.equal(f.owner.consume(journalRequest()),-1));
   assert.equal(seen,2);
   assert.ok(fs.statSync(f.journal).size>0);
   assert.equal(intent(f).state,1);
  }
 },
 {
  name:"intent sync failure is treated as durable",
  change:["if(sy.ok)result=1;","if(sy.ok||true)result=1;"],
  extra:[[intentSync,'const sy=observeHostIO(()=>{if(globalThis.__slice13Hook)globalThis.__slice13Hook();fsyncSync(intentFd);});']],
  check(api,t){
   const f=fixture(t,api);
   withHook(()=>{throw Error("intent sync");},()=>{
    assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
   });
   assert.equal(charges(f),0);
   f.close();
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"refusal does not persist an independent intent block",
  change:["const intentRecorded=markIntentRefusal(file,epoch,refusalStage,strictK3(evidence));","const intentRecorded=1;"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   const clean=refused(f,api);
   assert.equal(intent(f).state,4);
   f.close();
   fs.writeFileSync(f.journal,clean);
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"failed refusal persistence is not reported as lockdown",
  change:["if(w.lockdown||intentRecorded!==1){","if(false){"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   refused(f,api);
   assert.equal(f.port.lastJournalOutcome().reason,"REFUSAL_PERSIST_LOCKDOWN");
   assert.equal(f.port.lastJournalOutcome().refusalPersisted,false);
  }
 },
 {
  name:"retained refusal scope clears its intent",
  change:["if(durableRefusal||scopeFailed)return result.value;","if(durableRefusal||scopeFailed){const heldIntent=currentIntent();intentTransition(file,heldIntent,1,epoch,stage);return result.value;}"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   const clean=refused(f,api);
   f.close();
   fs.writeFileSync(f.journal,clean);
   assert.equal(intent(f).state,4);
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"failed journal write does not retain the armed intent",
  change:["const result=recordOnce(o);\n  if(result!==1)binding.ledger.failScope();","const result=recordOnce(o);\n  if(result!==1&&false)binding.ledger.failScope();"],
  extra:[["if(count>=MAX)return -1;","if(count>=0)return -1;"]],
  check(api,t){
   const f=fixture(t,api);
   assert.equal(f.owner.consume(journalRequest()),-1);
   assert.equal(intent(f).state,2);
   assert.equal(f.owner.handle().exit,-1);
   f.close();
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"live controller rearms an intent that is not clean",
  change:['const arm=hostGate("hostFailureArmK3",before.integrity,before.state,before.binding);',"const arm=1;"],
  check(api,t){
   const f=fixture(t,api);
   rewriteIntent(f,v=>{v.state=2;});
   assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
   assert.equal(charges(f),0);
   assert.equal(intent(f).state,2);
  }
 },
 {
  name:"live controller ignores substituted intent binding",
  change:["const binding=it.identity===intentIdentity?intentBinding(it,store,external):-1;","const binding=1;"],
  check(api,t){
   const f=fixture(t,api);
   const other=fixture(t);
   fs.writeFileSync(f.ledger+".intent",fs.readFileSync(other.ledger+".intent"));
   assert.equal(noEffect(f,api).evidence,-1);
   assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
   assert.equal(charges(f),0);
  }
 },
 {
  name:"caller releases effects for unknown evidence",
  change:["const caller=strictK3(raw);\n  if(closed||stopped||lockdown||ioFailed){","const caller=raw===-1?-1:1;\n  if(closed||stopped||lockdown||ioFailed){"],
  check(api,t){
   const f=fixture(t,api);
   for(const raw of [0,true,"1",2,undefined,null])assert.equal(noEffect(f,api,raw).reason,"CALLER_UNKNOWN");
   assert.equal(noEffect(f,api,-1).reason,"CALLER_DENIED");
   assert.equal(api.runOwnerCallerK3(f.port,1,()=>7).value,7);
  }
 },
 {
  name:"caller ignores durable intent changed during admission",
  change:["caller,strictK3(marker.evidence),it.integrity,own?1:it.state,it.binding);","caller,strictK3(marker.evidence),1,1,1);"],
  extra:[["const evidence=account.ledger.callerAdmission(raw);\n  if(evidence!==1)","globalThis.__slice13Hook?.();const evidence=account.ledger.callerAdmission(raw);\n  if(evidence!==1)"]],
  check(api,t){
   const f=fixture(t,api);
   withHook(()=>fs.writeFileSync(f.ledger+".intent","{"),()=>{
    assert.equal(noEffect(f,api).evidence,-1);
   });
  }
 },
 {
  name:"decision ignores failed journal verification",
  change:['const admitted=ledger.callerAdmission(observed);',"const admitted=1;"],
  extra:[["const observed=journal.verify(count,tail);","const observed=0;"],
         ["if(admitted!==1||!witness.ready||witness.gate.ownerWitnessExit(observed)!==1)","if(admitted!==1||!witness.ready)"]],
  check(api,t){
   const f=fixture(t,api);
   const r=f.port.decide(f.owner,request(),acl());
   assert.equal(r.exit,-1);
   assert.equal(r.reason,"JOURNAL");
   assert.equal(charges(f),0);
   assert.equal(f.owner.handle().exit,-1);
  }
 },
 {
  name:"successful journal write is not recorded",
  change:["noteLifecycle(2,1);",""],
  check(api,t){
   const f=fixture(t,api);
   assert.equal(f.owner.consume(journalRequest()),-1);
   assert.equal(f.port.journalLifecycle().WRITE.reason,"WRITE_VERIFIED");
  }
 },
 {
  name:"successful journal sync is not recorded",
  change:["noteLifecycle(3,1);",""],
  check(api,t){
   const f=fixture(t,api);
   assert.equal(f.owner.consume(journalRequest()),-1);
   assert.equal(f.port.journalLifecycle().SYNC.reason,"SYNC_VERIFIED");
  }
 },
 {
  name:"close failure does not persist a refusal",
  change:['if(closeResult!==1)binding.ledger.persistRefusal(5,0,"JOURNAL_CLOSE");',""],
  extra:[['if(!observeHostIO(()=>closeSync(fd)).ok)return -1;','if(!observeHostIO(()=>{closeSync(fd);throw Error("close");}).ok)return -1;']],
  check(api,t){
   const f=fixture(t,api);
   assert.equal(f.owner.closeOutcome().reason,"CLOSE_UNKNOWN");
   assert.equal(f.port.journalLifecycle().CLOSE.reason,"CLOSE_UNKNOWN");
   f.close();
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"restart accepts an intent bound to another ledger",
  change:["(store.evidence===1&&it.payload.store!==store.identity)","false"],
  check(api,t){
   const f=fixture(t,api);
   const other=fixture(t);
   f.close();
   rewriteIntent(f,v=>{v.store=intent(other).store;});
   assert.equal(api.inspectJournalRefusal(f.ledger).exit,-1);
   assert.equal(api.inspectJournalRefusal(f.ledger).evidence,-1);
   assertBlocked(f,api,-1);
  }
 },
 {
  name:"restart accepts an intent bound to another issuer",
  change:["(issuer.evidence===1&&it.payload.issuer!==issuer.identity)","false"],
  check(api,t){
   const f=fixture(t,api);
   const other=fixture(t);
   f.close();
   rewriteIntent(f,v=>{v.issuer=intent(other).issuer;});
   assert.equal(api.inspectJournalRefusal(f.ledger).exit,-1);
   assertBlocked(f,api,-1);
  }
 },
 {
  name:"inspection accepts an intent whose issuer is unavailable",
  change:['return Object.freeze({...it,binding:0,reason:"INTENT_BINDING_UNAVAILABLE"});',"return it;"],
  check(api,t){
   const f=fixture(t,api);
   f.close();
   fs.renameSync(f.ledger+".issuer",f.ledger+".issuer.saved");
   const seen=api.inspectJournalRefusal(f.ledger);
   assert.equal(seen.exit,-1);
   assert.equal(seen.evidence,0);
  }
 },
 {
  name:"locked restart check ignores substituted intent",
  change:["lockedIntent.integrity,lockedIntent.state,intentBinding(lockedIntent,store,external));","lockedIntent.integrity,lockedIntent.state,1);"],
  extra:[["const lockedIntent=readIntent(file);","globalThis.__slice13Hook?.();const lockedIntent=readIntent(file);"]],
  check(api,t){
   const f=fixture(t,api);
   const other=fixture(t);
   f.close();
   withHook(()=>fs.writeFileSync(f.ledger+".intent",fs.readFileSync(other.ledger+".intent")),()=>{
    assertBlocked(f,api,-1);
   });
  }
 },
 {
  name:"locked restart refusal loses its restart reason",
  change:['const refusedRestart=refuse("RESTART_REFUSED","HELD",lockedAdmission);','const refusedRestart=refuse("DIVERGENCE","HELD",lockedAdmission);'],
  extra:[["const lockedIntent=readIntent(file);","globalThis.__slice13Hook?.();const lockedIntent=readIntent(file);"]],
  check(api,t){
   const f=fixture(t,api);
   f.close();
   withHook(()=>fs.unlinkSync(f.ledger+".intent"),()=>assertBlocked(f,api,0));
  }
 },
 {
  name:"restart inspection ignores missing durable intent",
  change:["const evidence=hostGate(\"hostFailureAdmissionK3\",1,1,1,1,1,1,strictK3(marker.evidence),\n  it.integrity,it.state,it.binding);","const evidence=strictK3(marker.evidence);"],
  check(api,t){
   const f=fixture(t,api);
   f.close();
   fs.unlinkSync(f.ledger+".intent");
   const seen=api.inspectJournalRefusal(f.ledger);
   assert.equal(seen.exit,-1);
   assert.equal(seen.evidence,0);
  }
 },
 {
  name:"intent digest mismatch is accepted",
  change:['if(!encoded.bytes.equals(read.raw))return bad(-1,"INTENT_CORRUPT");',""],
  check(api,t){
   const f=fixture(t,api);
   f.close();
   rewriteIntent(f,v=>{v.sequence++;},false);
   assertBlocked(f,api,-1);
  }
 },
 {
  name:"recovery clears a substituted refused intent",
  change:["if(it.integrity===1&&it.binding!==1){","if(false){"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   const other=fixture(t);
   refused(f,api);
   f.close();
   rewriteIntent(f,v=>{v.store=intent(other).store;});
   const before=fs.readFileSync(f.ledger+".intent");
   const r=api.clearJournalRefusal(f.ledger,{token:1,expectedDigest:intent(f).digest,reason:"substituted recovery"});
   assert.equal(r.exit,-1);
   assert.deepEqual(fs.readFileSync(f.ledger+".intent"),before);
  }
 },
 {
  name:"recovery clears an intent without matching authority",
  change:['const allowed=hostGate("hostFailureRecoveryK3",token,match,it.integrity,it.state,1);',"const allowed=1;"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   const clean=refused(f,api);
   f.close();
   fs.writeFileSync(f.journal,clean);
   const digest=intent(f).digest;
   for(const token of [0,-1])assert.equal(api.clearJournalRefusal(f.ledger,{token,expectedDigest:digest,reason:"unauthorized"}).exit,-1);
   assert.equal(api.clearJournalRefusal(f.ledger,{token:1,expectedDigest:"0".repeat(64),reason:"wrong digest"}).exit,-1);
   assert.equal(restartExit(f),-1);
   assert.equal(api.clearJournalRefusal(f.ledger,{token:1,expectedDigest:digest,reason:"verified recovery"}).exit,1);
   assert.equal(restartExit(f),1);
  }
 },
 {
  name:"startup tamper does not persist an independent intent block",
  change:["markIntentRefusal(file,head.epoch,4,-1);",""],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   const {clean}=tamper(f);
   f.close();
   assert.equal(restartExit(f,api),-1);
   assert.equal(intent(f).state,4);
   fs.writeFileSync(f.journal,clean);
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"standalone WAL refusal does not persist an independent intent block",
  change:["if(priorIntent.present)armed=markIntentRefusal(options.ledgerFile,recoveryEpoch,4,-1);","if(priorIntent.present)armed=1;"],
  extra:[failMarker],
  check(api,t){
   const f=fixture(t,api);
   f.close();
   const r=api.recoverJournalWal(Buffer.from("torn"),{ledgerFile:f.ledger,epoch:1});
   assert.equal(r.exit,-1);
   assert.equal(intent(f).state,4);
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"fenced controller writes over its successor intent",
  change:["if(current!==1&&!(allowClosed&&closed)){","if(false){"],
  check(api,t){
   const f=fixture(t,api);
   const next=api.createAccessPort(f.ledger,profile(),1);
   try{
    assert.equal(next.inspect().exit,1);
    const before=fs.readFileSync(f.ledger+".intent");
    assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
    assert.deepEqual(fs.readFileSync(f.ledger+".intent"),before);
   }finally{next.close();}
  }
 },
 {
  name:"caller effect exception clears the armed intent",
  change:["account.ledger.failScope();","/* mutant: forget failed effect */"],
  check(api,t){
   const f=fixture(t,api);
   const r=api.runOwnerCallerK3(f.port,1,()=>{throw Error("effect");});
   assert.equal(r.exit,-1);
   assert.equal(intent(f).state,2);
   f.close();
   assert.equal(restartExit(f),-1);
  }
 },
 {
  name:"changed in-flight intent is cleared as completed",
  change:["const completed=after.integrity===1&&after.digest===armedDigest?1:0;","const completed=1;"],
  check(api,t){
   const f=fixture(t,api);
   const r=api.runOwnerCallerK3(f.port,1,()=>{rewriteIntent(f,v=>{v.sequence++;});return 7;});
   assert.equal(r.exit,-1);
   assert.equal(intent(f).state,2);
   f.close();
   assert.equal(restartExit(f),-1);
  }
 },
];

function policyProbe(g){
 const k=[-1,0,1,2];
 for(const v of k){
  assert.equal(g.hostFailureNormalizeK3(v),v===1?1:v===-1?-1:0);
  for(const w of k){
   const expected=v===-1||w===-1?-1:v===1&&w===1?1:0;
   assert.equal(g.hostFailureCombineK3(v,w),expected);
  }
  for(const stage of [0,1,2,3,4,5,6,7,8]){
   const valid=stage>=1&&stage<=7;
   assert.equal(g.hostFailureLifecycleK3(stage,v),!valid?-1:v===1?1:v===-1?-1:0);
   assert.equal(g.hostFailureReasonK3(stage,v),!valid?0:stage*10+(v===1?1:v===-1?3:2));
  }
 }
 for(const integrity of [-1,0,1])for(const state of [0,1,2,3,4,5])for(const binding of [-1,0,1]){
  const expected=integrity===-1||binding===-1?-1:integrity!==1||binding!==1?0:
   state===1?1:state===2||state===3?0:-1;
  assert.equal(g.hostFailureIntentK3(integrity,state,binding),expected);
  assert.equal(g.hostFailureArmK3(integrity,state,binding),expected);
  for(const completed of [-1,0,1])for(const refusal of [-1,0,1]){
   const clear=integrity!==1||binding!==1||state!==2||refusal!==1?-1:completed===1?1:0;
   assert.equal(g.hostFailureClearK3(integrity,state,binding,completed,refusal),clear);
  }
 }
 for(let index=0;index<10;index++)for(const v of [-1,0,1,2]){
  const args=[1,1,1,1,1,1,1,1,1,1];
  args[index]=v;
  const expected=index===8?(v===1?1:v===2?0:-1):v===1?1:v===-1?-1:0;
  assert.equal(g.hostFailureAdmissionK3(...args),expected);
 }
 for(const token of [-1,0,1])for(const digest of [-1,0,1])for(const integrity of [-1,0,1])
 for(const state of [0,1,2,3,4,5])for(const marker of [-1,0,1]){
  let expected;
  if(token!==1||digest!==1||integrity===-1||marker===-1)expected=-1;
  else if(integrity!==1||marker!==1)expected=0;
  else expected=[2,3,4].includes(state)?1:-1;
  assert.equal(g.hostFailureRecoveryK3(token,digest,integrity,state,marker),expected);
 }
}

const policySource=fs.readFileSync(new URL("../../src/owner-host-failure-gate.fungi",import.meta.url),"utf8");
function mutateFlow(flow,before,after){
 const start=policySource.indexOf("pure flow "+flow+"(");
 assert.ok(start>=0,flow);
 const next=policySource.indexOf("\npure flow ",start+1);
 const end=next<0?policySource.length:next;
 return policySource.slice(0,start)+replaceOnce(policySource.slice(start,end),before,after)+policySource.slice(end);
}

const policyMutants=[
 ["hostFailureNormalizeK3","malformed caller evidence becomes verified","  return 0\n}","  return 1\n}"],
 ["hostFailureCombineK3","left denial is ignored","  if left == -1 { return -1 }","  if left == -1 { return 1 }"],
 ["hostFailureCombineK3","right denial is ignored","  if right == -1 { return -1 }","  if right == -1 { return 1 }"],
 ["hostFailureCombineK3","left unknown is ignored","  if left != 1 { return 0 }","  if left != 1 { return 1 }"],
 ["hostFailureCombineK3","right unknown is ignored","  if right != 1 { return 0 }","  if right != 1 { return 1 }"],
 ["hostFailureLifecycleK3","invalid low lifecycle stage is accepted","  if stage < 1 { return -1 }","  if stage < 1 { return 1 }"],
 ["hostFailureLifecycleK3","invalid high lifecycle stage is accepted","  if stage > 7 { return -1 }","  if stage > 7 { return 1 }"],
 ["hostFailureReasonK3","unknown lifecycle reason is reported as verified","  return stage * 10 + 2","  return stage * 10 + 1"],
 ["hostFailureIntentK3","armed intent admits restart","    2 => return 0","    2 => return 1"],
 ["hostFailureIntentK3","unknown refusal admits restart","    3 => return 0","    3 => return 1"],
 ["hostFailureIntentK3","denied intent admits restart","    _ => return -1","    _ => return 1"],
 ["hostFailureIntentK3","unknown binding admits restart","  if binding != 1 { return 0 }","  if binding != 1 { return 1 }"],
 ["hostFailureAdmissionK3","caller and marker are ignored","return hostFailureCombineK3(lifecycle, hostFailureCombineK3(callerAndMarker, durable))","return hostFailureCombineK3(lifecycle, durable)"],
 ["hostFailureAdmissionK3","lifecycle failures are ignored","return hostFailureCombineK3(lifecycle, hostFailureCombineK3(callerAndMarker, durable))","return hostFailureCombineK3(1, hostFailureCombineK3(callerAndMarker, durable))"],
 ["hostFailureAdmissionK3","durable intent is ignored","return hostFailureCombineK3(lifecycle, hostFailureCombineK3(callerAndMarker, durable))","return hostFailureCombineK3(lifecycle, callerAndMarker)"],
 ["hostFailureArmK3","arming ignores existing intent","return hostFailureIntentK3(integrity, intentState, binding)","return 1"],
 ["hostFailureClearK3","clearing ignores binding","  if binding != 1 { return -1 }","  if binding != 1 { return 1 }"],
 ["hostFailureClearK3","clearing ignores refusal","  if refusal != 1 { return -1 }","  if refusal != 1 { return 1 }"],
 ["hostFailureClearK3","clearing ignores incomplete operation","  if completed != 1 { return 0 }","  if completed != 1 { return 1 }"],
 ["hostFailureRecoveryK3","recovery ignores authority","  if token != 1 { return -1 }","  if token != 1 { return 1 }"],
 ["hostFailureRecoveryK3","recovery ignores digest mismatch","  if digestMatch != 1 { return -1 }","  if digestMatch != 1 { return 1 }"],
 ["hostFailureRecoveryK3","recovery ignores unknown marker","  if marker != 1 { return 0 }","  if marker != 1 { return 1 }"],
];

async function runScenario(check,api){
 const cleanups=[];
 try{
  await check(api,{after:fn=>cleanups.push(fn)});
 }finally{
  delete globalThis.__slice13Hook;
  for(const cleanup of cleanups.reverse())cleanup();
 }
}

test("Slice 13 targeted host mutation tests kill every host-failure-path mutant",async t=>{
 const survivors=[];
 for(const mutant of hostMutants){
  const extra=mutant.extra??[];
  // Validate mutation anchors outside the kill-detection boundary.
  replaceOnce(source,...mutant.change);
  try{
   const baseline=await patched(extra);
   await runScenario(mutant.check,baseline);
  }catch(error){
   t.diagnostic("BASELINE FAILED: "+mutant.name+": "+error.message);
   survivors.push("baseline: "+mutant.name);
   continue;
  }
  const mutantApi=await patched([...extra,mutant.change]);
  let killed=false;
  try{
   await runScenario(mutant.check,mutantApi);
  }catch(error){
   if(!(error instanceof assert.AssertionError))throw error;
   killed=true;
  }
  t.diagnostic((killed?"KILLED: ":"SURVIVED: ")+mutant.name);
  if(!killed)survivors.push(mutant.name);
 }
 t.diagnostic("Slice 13 host mutants killed: "+(hostMutants.length-survivors.length)+"/"+hostMutants.length);
 assert.deepEqual(survivors,[]);
});

test("Slice 13 targeted Fungi mutation tests kill every host-failure-policy mutant",async t=>{
 const baseline=await compile(policySource,"owner-host-failure-gate.fungi");
 policyProbe(baseline.exports);
 const survivors=[];
 for(const [flow,name,before,after] of policyMutants){
  const changed=mutateFlow(flow,before,after);
  const built=await compile(changed,"owner-host-failure-gate.fungi");
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(built.wasm)).length,0);
  let killed=false;
  try{policyProbe(built.exports);}
  catch(error){
   if(!(error instanceof assert.AssertionError))throw error;
   killed=true;
  }
  t.diagnostic((killed?"KILLED: ":"SURVIVED: ")+flow+": "+name);
  if(!killed)survivors.push(flow+": "+name);
 }
 t.diagnostic("Slice 13 policy mutants killed: "+(policyMutants.length-survivors.length)+"/"+policyMutants.length);
 assert.deepEqual(survivors,[]);
});
