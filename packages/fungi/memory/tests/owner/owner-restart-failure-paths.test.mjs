import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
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
const MARKER_WRITE = 'const w=writeRefusalMarker(file,stageCode,evidence,epoch,reason,1,"");';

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
function freshProcess(f){
  const script=`
    const [url,ledger]=process.argv.slice(1);
    const api=await import(url);
    const p=api.createAccessPort(ledger,{page:4096,cap:8192,applicable:8192,outside:0,slots:2,measured:1,expires:Date.now()+30000},1);
    console.log(JSON.stringify({inspect:p.inspect(),journal:p.lastJournalOutcome()}));
    p.close();
  `;
  const r=spawnSync(process.execPath,["--input-type=module","-e",script,ownerUrl.href,f.ledger],
    {encoding:"utf8",timeout:15000,windowsHide:true});
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
}
function tamper(f){
  assert.equal(f.owner.consume(journalRequest()),-1);
  assert.ok(fs.statSync(f.journal).size>0);
  const anchor=f.owner.anchor();
  const clean=fs.readFileSync(f.journal);
  fs.writeFileSync(f.journal,"TAMPERED");
  return {anchor,clean};
}

test("Slice 13 pinned policy is reproducible, zero-import, and matches its manifest", async () => {
  const {buildOwnerHostFailureGate}=await import("../../wasm/owner-host-failure-gate.mjs");
  const a=await buildOwnerHostFailureGate();
  const b=await buildOwnerHostFailureGate();
  assert.deepEqual(a.wasm,b.wasm);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(a.wasm)).length,0);
  const pin=a.manifest.artifacts["wasm/owner_host_failure_gate.wasm"];
  assert.ok(source.includes(pin.sha256));
  assert.ok(source.includes("owner_host_failure_gate.wasm\",import.meta.url),"+pin.bytes+","));
});

test("Slice 13 every journal lifecycle step exposes explicit K3 outcomes", async t => {
  const f=fixture(t);
  assert.equal(f.owner.journalLifecycle().CREATE.evidence,1);
  assert.equal(f.owner.journalLifecycle().WRITE.reason,"WRITE_NOT_OBSERVED");
  assert.equal(f.owner.consume(journalRequest()),-1);
  assert.ok(fs.statSync(f.journal).size>0);
  const anchor=f.owner.anchor();
  assert.deepEqual(
    [ownerApi.verifyJournalOutcome(f.journal,anchor).evidence,ownerApi.verifyJournalOutcome(f.journal,anchor).reason],
    [1,"VERIFY_VERIFIED"]);
  assert.equal(f.owner.closeOutcome().reason,"CLOSE_VERIFIED");
  const life=f.port.journalLifecycle();
  for(const [stage,code] of [["CREATE",11],["WRITE",21],["SYNC",31],["VERIFY",41],["CLOSE",51]]){
    assert.equal(life[stage].evidence,1,stage);
    assert.equal(life[stage].exit,1,stage);
    assert.equal(life[stage].reasonCode,code,stage);
    assert.equal(life[stage].reason,stage+"_VERIFIED",stage);
    assert.equal(Object.isFrozen(life[stage]),true);
  }
  assert.equal(intent(f).state,1);

  const cases=[
    ["CREATE","const fdStat=observeHostIO(()=>fstatSync(fd,{bigint:true}));",
      'const fdStat=observeHostIO(()=>{throw Error("create");});',0,12],
    ["WRITE","observeHostIO(()=>writeSync(fd,b))",'observeHostIO(()=>{throw Error("write");})',0,22],
    ["SYNC","observeHostIO(()=>fsyncSync(fd))",'observeHostIO(()=>{throw Error("sync");})',0,32],
    ["CLOSE","if(!observeHostIO(()=>closeSync(fd)).ok)return -1;",
      'if(!observeHostIO(()=>{closeSync(fd);throw Error("close");}).ok)return -1;',0,52],
  ];
  for(const [stage,before,after,evidence,code] of cases){
    const api=await patched([[before,after]]);
    const x=fixture(t,api,stage!=="CREATE");
    if(stage==="CREATE")x.owner=api.createOwner(x.journal,1,4,2,x.port);
    if(stage==="WRITE"||stage==="SYNC")assert.equal(x.owner.consume(journalRequest()),-1);
    if(stage==="CLOSE"){
      const out=x.owner.closeOutcome();
      assert.equal(out.evidence,0);
      assert.equal(out.reason,"CLOSE_UNKNOWN");
    }
    const out=x.port.journalLifecycle()[stage];
    assert.equal(out.evidence,evidence,stage);
    assert.equal(out.exit,-1,stage);
    assert.equal(out.reasonCode,code,stage);
    assert.equal(out.reason,stage+"_UNKNOWN",stage);
    x.close();
    assertBlocked(x);
  }

  const v=fixture(t);
  const {anchor:va,clean}=tamper(v);
  const denied=ownerApi.verifyJournalOutcome(v.journal,va);
  assert.equal(denied.evidence,-1);
  assert.equal(denied.reason,"VERIFY_DENIED");
  assert.equal(v.port.journalLifecycle().VERIFY.reasonCode,43);
  v.close();
  fs.writeFileSync(v.journal,clean);
  assertBlocked(v,ownerApi,-1);
});

async function callerScenario(api,t){
  const f=fixture(t,api);
  let effects=0;
  for(const [raw,evidence,reason] of [
    [0,0,"CALLER_UNKNOWN"],[-1,-1,"CALLER_DENIED"],
    [true,0,"CALLER_UNKNOWN"],["1",0,"CALLER_UNKNOWN"],[2,0,"CALLER_UNKNOWN"],
    [undefined,0,"CALLER_UNKNOWN"],[null,0,"CALLER_UNKNOWN"],
  ]){
    const r=api.runOwnerCallerK3(f.port,raw,()=>{effects++;});
    assert.equal(r.exit,-1);
    assert.equal(r.evidence,evidence);
    assert.equal(r.reason,reason);
  }
  assert.equal(effects,0);
  assert.equal(api.runOwnerCallerK3(f.port,1,()=>{effects++;return 7;}).value,7);
  assert.equal(effects,1);

  const unknown=f.port.decide(f.owner,request(),acl({complete:0}));
  const denied=f.port.decide(f.owner,request(),acl({grant:-1}));
  assert.equal(unknown.exit,-1);
  assert.equal(denied.exit,-1);
  assert.equal(unknown.entitlement,0);
  assert.equal(denied.entitlement,-1);
  assert.equal(charges(f),0);
  assert.equal(f.owner.handle().generation,2);
}
test("Slice 13 real callers withhold effects for raw UNKNOWN and DENY and preserve their distinction",async t=>{
  await callerScenario(ownerApi,t);
  for(const raw of [0,-1]){
    const api=await patched([["const observed=journal.verify(count,tail);","const observed="+raw+";"]]);
    const f=fixture(t,api);
    const r=f.port.decide(f.owner,request(),acl());
    assert.equal(r.exit,-1);
    assert.equal(r.memory,raw);
    assert.equal(r.reason,"JOURNAL");
    assert.equal(charges(f),0);
    // Failed journal verification permanently withholds this owner's handle.
    assert.equal(f.owner.handle().exit,-1);
    assert.equal(f.owner.handle().generation,undefined);
    assert.equal(f.owner.anchor().exit,-1);
    assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
    assert.equal(f.owner.consume(journalRequest()),-1);
    assert.equal(charges(f),0);
    assert.equal(fs.statSync(f.journal).size,0);
  }
});

const failMarker=[MARKER_OPEN,'const opened=observeHostIO(()=>{throw Error("injected refusal-marker failure");});'];

async function failedMarkerScenario(api,t){
  const f=fixture(t,api);
  const {anchor,clean}=tamper(f);
  assert.equal(api.verifyJournal(f.journal,anchor),false);
  const out=f.port.lastJournalOutcome();
  assert.equal(out.reason,"REFUSAL_PERSIST_LOCKDOWN");
  assert.equal(out.refusalPersisted,false);
  assert.equal(fs.existsSync(f.ledger+".refusal"),false);
  assert.equal(intent(f).state,4);
  f.close();
  fs.writeFileSync(f.journal,clean);
  assertBlocked(f,ownerApi,-1);
  return f;
}

test("Slice 13 failed refusal-marker persistence blocks a fresh supervisor process across restart",async t=>{
  const api=await patched([failMarker]);
  const f=await failedMarkerScenario(api,t);
  const child=freshProcess(f);
  assert.equal(child.inspect.exit,-1);
  assert.equal(child.inspect.reason,"RESTART_REFUSED");
  assert.equal(child.journal.reason,"INTENT_REFUSED");

  const marker=ownerApi.inspectJournalRefusal(f.ledger);
  assert.equal(marker.exit,-1);
  assert.equal(marker.intentState,4);
  assert.equal(ownerApi.clearJournalRefusal(f.ledger,{token:0,expectedDigest:marker.digest,reason:"unknown"}).exit,-1);
  assert.equal(ownerApi.clearJournalRefusal(f.ledger,{token:-1,expectedDigest:marker.digest,reason:"denied"}).exit,-1);
  assert.equal(ownerApi.clearJournalRefusal(f.ledger,{token:1,expectedDigest:"0".repeat(64),reason:"wrong"}).exit,-1);
  assertBlocked(f);
  const cleared=ownerApi.clearJournalRefusal(f.ledger,{token:1,expectedDigest:marker.digest,reason:"verified recovery"});
  assert.equal(cleared.exit,1);
  const next=ownerApi.createAccessPort(f.ledger,profile(),1);
  assert.equal(next.inspect().exit,1);
  assert.equal(next.inspect().epoch,2);
  next.close();
});

function crashChild(t,point,extra=[]){
  const dir=fs.mkdtempSync(join(tmpdir(),"owner-intent-crash-"));
  const f={dir,ledger:join(dir,"ledger"),journal:join(dir,"journal"),close(){}};
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  let changes=[];
  if(point==="before")changes=[[MARKER_OPEN,'process.exit(71);'+MARKER_OPEN]];
  if(point==="after")changes=[[MARKER_WRITE,MARKER_WRITE+"process.exit(72);"]];
  if(point==="journal")changes=[["const written=observeHostIO(()=>writeSync(fd,b));","process.exit(73);const written=observeHostIO(()=>writeSync(fd,b));"]];
  if(point==="recorded")changes=[];
  changes=[...changes,...extra];
  const payload=join(dir,"child.json");
  fs.writeFileSync(payload,JSON.stringify({url:ownerUrl.href,dir,changes,point,request:journalRequest(),profile:profile()}));
  const script=`
    import fs from "node:fs";
    import {join} from "node:path";
    const p=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
    let s=fs.readFileSync(new URL(p.url),"utf8").replaceAll("import.meta.url",JSON.stringify(p.url));
    for(const [a,b] of p.changes){
      if(s.split(a).length!==2)process.exit(90);
      s=s.replace(a,()=>b);
    }
    const api=await import("data:text/javascript;base64,"+Buffer.from(s).toString("base64"));
    const ledger=join(p.dir,"ledger"),journal=join(p.dir,"journal");
    const port=api.createAccessPort(ledger,p.profile,0);
    const owner=api.createOwner(journal,1,4,2,port);
    if(p.point==="journal"){owner.consume(p.request);process.exit(91);}
    owner.consume(p.request);
    if(p.point==="recorded")process.exit(74);
    const anchor=owner.anchor();
    fs.copyFileSync(journal,journal+".clean");
    fs.writeFileSync(journal,"TAMPERED");
    api.verifyJournal(journal,anchor);
    process.exit(92);
  `;
  const r=spawnSync(process.execPath,["--input-type=module","-e",script,payload],
    {encoding:"utf8",timeout:15000,windowsHide:true});
  return {f,status:r.status,stderr:r.stderr};
}

test("Slice 13 process interruption before and after recording a refusal blocks restart",t=>{
  for(const [point,status] of [["before",71],["after",72],["journal",73]]){
    const {f,status:actual,stderr}=crashChild(t,point);
    assert.equal(actual,status,point+" "+stderr);
    assert.equal(charges(f),0,point);
    assert.notEqual(intent(f).state,1,point);
    if(point==="before")assert.equal(fs.existsSync(f.ledger+".refusal"),false);
    if(point==="after")assert.equal(fs.existsSync(f.ledger+".refusal"),true);
    if(fs.existsSync(f.journal+".clean"))fs.copyFileSync(f.journal+".clean",f.journal);
    assertBlocked(f);
    assertBlocked(f);
    if(point==="after"){
      // Removing the refusal marker must not remove the independent intent block.
      fs.unlinkSync(f.ledger+".refusal");
      assertBlocked(f);
    }
  }
});

test("Slice 13 clean takeover and restart after a fully recorded journal refusal remain allowed",t=>{
  const f=fixture(t);
  assert.equal(f.owner.consume(journalRequest()),-1);
  assert.ok(fs.statSync(f.journal).size>0);
  assert.equal(intent(f).state,1);
  const next=ownerApi.createAccessPort(f.ledger,profile(),1);
  assert.equal(next.inspect().exit,1);
  assert.equal(next.inspect().epoch,2);
  assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
  assert.equal(intent(f).state,1);
  next.close();

  const c=crashChild(t,"recorded");
  assert.equal(c.status,74,c.stderr);
  assert.equal(intent(c.f).state,1);
  const restarted=freshProcess(c.f);
  assert.equal(restarted.inspect.exit,1);
  assert.equal(restarted.inspect.epoch,2);
});

test("Slice 13 missing, corrupt, or substituted intent and failed intent sync fail closed",async t=>{
  for(const kind of ["missing","corrupt","substituted"]){
    const f=fixture(t);
    f.close();
    if(kind==="missing")fs.unlinkSync(f.ledger+".intent");
    if(kind==="corrupt")fs.writeFileSync(f.ledger+".intent","{");
    if(kind==="substituted"){
      const other=fixture(t);
      other.close();
      fs.writeFileSync(f.ledger+".intent",fs.readFileSync(other.ledger+".intent"));
    }
    assertBlocked(f,ownerApi,kind==="missing"?0:-1);
    const inspected=ownerApi.inspectJournalRefusal(f.ledger);
    assert.equal(inspected.exit,-1);
    assert.equal(inspected.evidence,kind==="missing"?0:-1);
  }

  const api=await patched([[
    "const sy=observeHostIO(()=>fsyncSync(intentFd));",
    'const sy=observeHostIO(()=>{if(globalThis.__slice13FailIntentSync)throw Error("intent sync");fsyncSync(intentFd);});'
  ]]);
  const f=fixture(t,api);
  globalThis.__slice13FailIntentSync=true;
  try{
    assert.equal(f.port.decide(f.owner,request(),acl()).exit,-1);
  }finally{delete globalThis.__slice13FailIntentSync;}
  assert.equal(charges(f),0);
  f.close();
  assertBlocked(f,ownerApi,0);
});

test("Slice 13 startup and standalone WAL recovery retain intent when refusal persistence fails",async t=>{
  const api=await patched([failMarker]);
  const f=fixture(t,api);
  const {clean}=tamper(f);
  f.close();
  const restart=api.createAccessPort(f.ledger,profile(),1);
  assert.equal(restart.inspect().exit,-1);
  restart.close();
  assert.equal(fs.existsSync(f.ledger+".refusal"),false);
  assert.equal(intent(f).state,4);
  fs.writeFileSync(f.journal,clean);
  assertBlocked(f,ownerApi,-1);

  const x=fixture(t,api);
  x.close();
  const r=api.recoverJournalWal(Buffer.from("torn"),{ledgerFile:x.ledger,epoch:1});
  assert.equal(r.exit,-1);
  assert.equal(r.refusalPersisted,false);
  assert.equal(intent(x).state,4);
  assertBlocked(x,ownerApi,-1);
});
