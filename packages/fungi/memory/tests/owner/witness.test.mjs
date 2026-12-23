import {withSimulatedDispatch} from "./simulated-dispatch.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
import {tmpdir} from "node:os";
import {createOwner,createAccessPort,verifyJournal} from "../../host/owner.mjs";
import {buildWitness,witnessSource} from "../../wasm/witness.mjs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const page=4096,full=67108864;
const path=()=>mkdtempSync(join(tmpdir(),"page-budget-"));
const profile=changes=>({page,cap:full,applicable:full,outside:0,slots:2,measured:1,expires:Date.now()+30000,...changes});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

const hash=text=>createHash("sha256").update(text).digest("hex");
function issue(t) {
 const file=join(path(),"refusals"),db=join(path(),"protected.db");
 const port=createAccessPort(db,profile(),0);
 const a=createOwner(file,1,1,1,port);
 const request={...fields,...a.handle(),bytes:1};
 const facts={...acl,...a.handle()};
 const stale={...request,generation:2};
 assert.equal(a.consume(stale),-1);
 const prior=a.anchor();
 assert.equal(verifyJournal(file,prior),true);
 const first=readFileSync(file,"utf8");
 assert.equal(a.consume({...stale,generation:3}),-1);
 const latest=a.anchor();
 assert.deepEqual([latest.count,prior.count],[2,1]);
 assert.equal(verifyJournal(file,latest),true);
 t.after(()=>{a.close();return port.close();});
 return {db,file,port,a,request,facts,prior,first,latest,text:readFileSync(file,"utf8")};
}
function rewrite(text) {
 let previous="0".repeat(64);
 const lines=text.trimEnd().split("\n");
 const output=lines.map(line=>{
  const {digest,...body}=JSON.parse(line);
  body.observedGen+=20;
  body.previous=previous;
  previous=hash(JSON.stringify(body));
  return JSON.stringify({...body,digest:previous});
 });
 return {text:output.join("\n")+"\n",anchor:{count:lines.length,digest:previous}};
}

test("externally witnessed refusal log rejects forged tails, rollback, loss and reordering on restart",t=>{
 for(const kind of ["replacement","rewrite","prior","truncated","reverse","lost","same bytes"]){
  const {file,a,db,port,prior,first,request,facts,text,latest}=issue(t);
  const fresh=rewrite(text);
  const lines=text.trimEnd().split("\n");
  const changes={
   replacement:()=>writeFileSync(file,first),rewrite:()=>writeFileSync(file,fresh.text),
   prior:()=>writeFileSync(file,first),truncated:()=>writeFileSync(file,text.slice(0,-1)),
   reverse:()=>writeFileSync(file,lines.reverse().join("\n")+"\n"),
   lost:()=>renameSync(file,file+".away"),
   "same bytes":()=>{renameSync(file,file+".away");return writeFileSync(file,text,{flag:"wx"});}
  };
  changes[kind]();
  for(const value of [latest,prior,{...prior},fresh.anchor])assert.equal(verifyJournal(file,value),false);
  const result=port.decide(a,request,facts);
  assert.equal(result.exit,-1,kind);
  assert.equal(result.reason,"JOURNAL",kind);
  assert.equal(port.inspect().issued,0);
  const reopened=createAccessPort(db,profile(),1);
  assert.equal(reopened.inspect().exit,-1,kind);
  reopened.close();
 }
});

test("missing issuer or a rolled back ledger cannot issue the same epoch twice",t=>{
 const {db,port,file,a,request,facts,latest}=issue(t);
  assert.equal(verifyJournal(file,{...latest}),false);
 assert.equal(port.close(),1);
 const snapshot=readFileSync(db);
 const next=createAccessPort(db,profile(),1);
 assert.equal(next.inspect().epoch,2);
 assert.equal(next.close(),1);
 writeFileSync(db,snapshot);
 for(const previous of [0,1,2]){
  assert.equal(createAccessPort(db,profile(),previous).inspect().exit,-1);
 }
 assert.equal(port.decide(a,request,facts).exit,-1);
 renameSync(db+".issuer",db+".issuer.away");
 for(const previous of [0,1,2])assert.equal(createAccessPort(db,profile(),previous).inspect().exit,-1);
});

test("a tampered journal invalidates existing tickets and legacy routes never issue a debit",t=>{
 const {port,file,a,request,facts}=issue(t);
 const r=port.decide(a,request,facts);
 assert.equal(r.exit,1);
 writeFileSync(file,"");
 assert.equal(port.run(r.ticket,"ignored",facts).reason,"AUTHORITY");
 assert.equal(port.inspect().used,page);
 assert.equal(port.cancel(r.ticket).exit,1);
 const bypass=createOwner(join(path(),"public"),1,1,1);
 assert.equal(bypass.consume(request,facts),-1);
 assert.equal(port.decide(bypass,request,facts).exit,-1);
 assert.equal(createAccessPort().decide(a,request,facts).exit,-1);
 assert.equal(port.inspect().issued,1);
 bypass.close();
});


function sibling(t,api,port,epoch=1,id=2){
 const file=join(path(),"sibling");
 const owner=api.createOwner(file,epoch,id,1,port);
 t.after(()=>owner.close());
 const h=owner.handle();
 const facts={...acl,...h};
 const reserve=()=>port.decide(owner,{...fields,...h,bytes:1},facts);
 return {file,owner,h,facts,reserve};
}

const local={createOwner};
for(const [event,verdict] of [["loss",0],["truncation",-1],["rewrite",-1],["replacement",-1],["mixed",-1]]){
 test("live peer journal blocks a reservation after "+event,t=>{
  const {db,file,port,text}=issue(t);
  const peer=sibling(t,local,port);
  const other=event==="mixed"?sibling(t,local,port,1,3):peer;
  const missing=event==="loss"||event==="mixed";
  if(missing||event==="replacement")renameSync(file,file+".held");
  if(event==="replacement")writeFileSync(file,text,{flag:"wx"});
  if(event==="truncation")writeFileSync(file,text.slice(0,-1));
  if(event==="rewrite"){
   const changed=text.replace('"observedGen":2','"observedGen":9');
   assert.equal(changed.length,text.length);
   assert.notEqual(changed,text);
   writeFileSync(file,changed);
  }
  if(event==="mixed"){
   writeFileSync(other.file,"X");
  }
  const denied=peer.reserve();
  assert.deepEqual([denied.exit,denied.memory,Object.hasOwn(denied,"ticket")],[-1,verdict,false]);
  assert.deepEqual(peer.owner.handle(),peer.h);
  assert.equal(port.inspect().issued,0);
  const restart=createAccessPort(db,profile(),1);
  t.after(()=>restart.close());
  assert.deepEqual([restart.inspect().exit,restart.inspect().memory],[-1,verdict]);
  return assert.equal(port.inspect().issued,0);
 });
}

test("live peer journal from an earlier epoch still protects the group",t=>{
 const {port,a,file,db}=issue(t);
 assert.equal(a.close(),1);
 assert.equal(port.close(),1);
 const next=createAccessPort(db,profile(),1);
 t.after(()=>next.close());
 assert.equal(next.inspect().epoch,2);
 const peer=sibling(t,local,next,2);
 writeFileSync(file,"");
 const ans=peer.reserve();
 assert.deepEqual([ans.exit,ans.memory],[-1,-1]);
 return assert.equal(next.inspect().used,0);
});

test("live peer journal loss withholds a pending dispatch and keeps cancellation single use",t=>{
 const {port,file}=issue(t);
 const peer=sibling(t,local,port);
 const pending=peer.reserve();
 assert.equal(pending.exit,1);
 renameSync(file,file+".held");
 const denied=port.run(pending.ticket,"unverified",peer.facts);
 assert.deepEqual([denied.exit,denied.memory,denied.reason,denied.cleanup],[-1,0,"AUTHORITY","PENDING"]);
 assert.equal(port.inspect().used,page);
 assert.equal(port.cancel(pending.ticket).exit,1);
 assert.equal(port.cancel(pending.ticket).exit,-1);
 return assert.equal(port.inspect().used,0);
});

test("live peer journal refusal stays closed after a temporary disappearance",t=>{
 const {port,file}=issue(t);
 const first=sibling(t,local,port);
 const second=sibling(t,local,port,1,3);
 renameSync(file,file+".held");
 const a=first.reserve();
 renameSync(file+".held",file);
 const b=second.reserve();
 assert.deepEqual([a.exit,a.memory,b.exit,b.memory],[-1,0,-1,0]);
 return assert.equal(port.inspect().issued,0);
});

test("live peer journal withholds new registrations and needs verified recovery",t=>{
 const {db,port,file}=issue(t);
 const peer=sibling(t,local,port);
 renameSync(file,file+".held");
 const late=sibling(t,local,port,1,3);
 renameSync(file+".held",file);
 assert.equal(late.reserve().exit,-1);
 assert.equal(peer.reserve().exit,-1);
 assert.equal(port.inspect().issued,0);
 const restart=createAccessPort(db,profile(),1);
 t.after(()=>restart.close());
 assert.equal(restart.inspect().epoch,2);
 const fresh=sibling(t,local,restart,2);
 const pending=fresh.reserve();
 assert.equal(pending.exit,1);
 return assert.equal(restart.cancel(pending.ticket).exit,1);
});

test("live peer journal distinguishes a stale receipt from actual missing bytes",t=>{
 const {file,prior,latest,port}=issue(t);
 const peer=sibling(t,local,port);
  assert.equal(verifyJournal(file,prior),false);
 const permitted=peer.reserve();
 assert.equal(permitted.exit,1);
 assert.equal(port.cancel(permitted.ticket).exit,1);
 const other=sibling(t,local,port,1,3);
 renameSync(file,file+".held");
  assert.equal(verifyJournal(file,latest),false);
 renameSync(file+".held",file);
 const result=other.reserve();
 assert.deepEqual([result.exit,result.memory],[-1,0]);
 writeFileSync(file,"");
 const changed=other.reserve();
 assert.deepEqual([changed.exit,changed.memory],[-1,-1]);
 return assert.equal(port.inspect().used,0);
});

// Simulate a receipt in an isolated copy. There is no worker or fault hook
// in the production API. Damage a different journal at each handoff.
async function journalHandoff(event,file){
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=withSimulatedDispatch(readFileSync(url,"utf8").replaceAll("\r","")).replaceAll("import.meta.url",JSON.stringify(url.href));
 const copy=source.replace("const fd=openWorker(path);",'const fd=openSync(new URL('+JSON.stringify(url.href)+'),"r");')
  .replace('  tickets.delete(ticket);\n  if(!fresh())','  tickets.delete(ticket);\n  damage("committed");\n  if(!fresh())')
  .replace('  function move(){','  function move(){damage("to"+to);')
  .replace(/const result=spawnSync\("\/proc\/self\/fd\/3",quote,[\s\S]*?\}\);/,[
   'calls++;',
   'damage("receipt");',
   'const reply=quote.join(" ");',
   'const result={status:0,stderr:"",stdout:"BACKED "+reply+"\\nCLEANED "+reply+"\\n"};'
  ].join("\n"));
 assert.equal(copy.includes("spawnSync("),false);
 for(const marker of ['damage("to"+to)','damage("committed")','damage("receipt")','calls++'])
  assert.equal(copy.split(marker).length,2);
 const inject='import {writeFileSync} from "node:fs"; export let calls=0;\n'
  +'function damage(when){if(when!=='+JSON.stringify(event)+')return;return writeFileSync('+JSON.stringify(file)+',"X");}\n';
 return import("data:text/javascript;base64,"+Buffer.from(inject+copy).toString("base64"));
}
for(const [event,calls] of [["intact",1],["to2",0],["committed",0],["receipt",1],["to5",1]]){
 test("live peer journal protects dispatch and refund at "+event,async t=>{
  const file=join(path(),"peer");
  const api=await journalHandoff(event,file);
  const port=api.createAccessPort(join(path(),"ledger"),profile(),0);
  const other=api.createOwner(file,1,1,1,port);
  t.after(()=>{other.close();return port.close();});
  const peer=sibling(t,api,port);
  const pending=peer.reserve();
  assert.equal(pending.exit,1);
  const result=port.run(pending.ticket,"ignored",peer.facts);
  assert.equal(api.calls,calls);
  assert.equal(port.run(pending.ticket,"ignored",peer.facts).exit,-1);
  assert.equal(api.calls,calls);
  if(event==="intact"){
   assert.deepEqual([result.exit,result.cleanup,port.inspect().used],[1,"RELEASED",0]);
   return assert.equal(port.cancel(pending.ticket).exit,-1);
  }
  assert.deepEqual([result.exit,result.memory,port.inspect().used],[-1,-1,page]);
  if(event==="to2"){
   assert.equal(port.cancel(pending.ticket).exit,1);
   return assert.equal(port.inspect().used,0);
  }
  assert.deepEqual([result.cleanup,port.inspect().quarantined],["QUARANTINED",1]);
  assert.equal(port.cancel(pending.ticket).exit,-1);
  return assert.equal(port.inspect().used,page);
 });
}

test("unsettled refusal blocks siblings and restart even with no journal bytes written",t=>{
 const file=fileURLToPath(new URL("./refusal-stop.mjs",import.meta.url));
 const payload=JSON.stringify({fields,acl,profile:profile()});
 const cases=[["before",81],["prior",81],["zero",85],["short",85],
  ["after-write",82],["after-sync",83],["after-anchor",87],["recorded",84]];
 for(const [kind,status] of cases){
  const root=path(),store=join(root,"ledger");
  const r=spawnSync(process.execPath,[file,kind,root,payload],
   {timeout:8000,killSignal:"SIGKILL",maxBuffer:4096,encoding:"utf8"});
  assert.equal(r.status,status,kind+" child missed stop point "+r.stderr);
  const text=readFileSync(join(root,"journal"),"utf8");
  if(kind==="before"||kind==="zero")assert.equal(text.length,0);
  if(kind==="short")assert.equal(text.length,8);
  if(kind==="prior"||kind==="after-write"||kind==="after-sync"||kind==="after-anchor"||kind==="recorded")
   assert.equal(JSON.parse(text).sequence,1);
  const db=new DatabaseSync(store+".issuer",{readOnly:true});
  const row=db.prepare("SELECT * FROM head WHERE id=1").get();
  const anchor=db.prepare("SELECT count FROM anchors WHERE epoch=1 AND allocation=1").get();
  assert.equal(anchor.count,Number(["prior","after-anchor","recorded"].includes(kind)),kind);
  db.close();
  const complete=kind==="recorded";
  for(const attempt of [1,2]){
   const p=createAccessPort(store,profile(),1);
   const result=p.inspect();
   if(complete){
    assert.equal(result.epoch,2);
    const next=createOwner(join(root,"next"),2,1,1,p);
    const ok=p.decide(next,{...fields,...next.handle(),bytes:1},{...acl,...next.handle()});
    assert.equal(ok.exit,1);
    assert.equal(p.cancel(ok.ticket).exit,1);
    next.close();
    p.close();
    break;
   }
   assert.deepEqual([result.exit,result.memory],[-1,0],kind+" attempt "+attempt);
   p.close();
  }
  assert.equal(row.journal_state,complete?"SEALED":"WRITING",kind);
 }
 t.diagnostic("Seven interrupted or failed writes withheld, one complete restart admitted");
 return;
});

// Use closed synthetic files and preserve file identity during a snapshot rollback.
for(const kind of ["missing registration","older tail","copied issuer","missing debit","changed binding"]){
 test("recovery withholds a one-sided rollback or replacement - "+kind,()=>{
  const root=path(),db=join(root,"ledger"),issuer=db+".issuer",file=join(root,"journal");
  const port=createAccessPort(db,profile(),0);
  const empty=readFileSync(issuer);
  const a=createOwner(file,1,1,1,port);
  const request={...fields,...a.handle(),bytes:1};
  const stale={...request,generation:2};
  assert.equal(a.consume(stale),-1);
  const prior=readFileSync(issuer),first=readFileSync(file);
  assert.equal(a.consume({...stale,generation:3}),-1);
  assert.equal(a.anchor().count,2);
  const before=readFileSync(db);
  const reserve=()=>port.decide(a,request,{...acl,...a.handle()}).exit;
  assert.equal(kind==="missing debit"?reserve():1,1);
  assert.equal(port.inspect().used,kind==="missing debit"?page:0);
  assert.equal(a.close(),1);
  assert.equal(port.close(),1);
  const changes={
   "missing registration":()=>writeFileSync(issuer,empty),
   "older tail":()=>{writeFileSync(file,first);return writeFileSync(issuer,prior);},
   "copied issuer":()=>{
    renameSync(issuer,issuer+".original");
    return writeFileSync(issuer,readFileSync(issuer+".original"),{flag:"wx",mode:0o600});
   },
   "missing debit":()=>writeFileSync(db,before),
   "changed binding":()=>{
    const other=new DatabaseSync(issuer);
    assert.equal(other.prepare("UPDATE anchors SET allocation=2 WHERE allocation=1").run().changes,1);
    return other.close();
   }
  };
  changes[kind]();
  for(const attempt of [1,2]){
   const next=createAccessPort(db,profile(),1);
   const result=next.inspect();
   next.close();
   assert.equal(result.exit,-1,kind+" attempt "+attempt);
   assert.equal(result.memory,-1,kind);
   const saved=new DatabaseSync(db,{readOnly:true});
   assert.equal(saved.prepare("SELECT epoch FROM controller").get().epoch,1);
   saved.close();
  }
  return;
 });
}

test("missing state is UNKNOWN and a live disagreement is DENY without a refund",t=>{
 for(const mode of ["issuer absent","budget absent","issuer changed","budget changed"]){
  const {db,port,a,request,facts}=issue(t);
  const decision=port.decide(a,request,facts);
  assert.equal(decision.exit,1);
  const absent=mode.endsWith("absent");
  const evidence=absent?0:-1;
  const other=new DatabaseSync(mode.startsWith("issuer")?db+".issuer":db);
  const set=other.prepare("UPDATE ledger_proof SET digest=?");
  const bad=absent?"":"0".repeat(64);
  assert.equal(set.run(bad).changes,1);
  other.close();
  const observed=port.inspect();
  assert.deepEqual([observed.exit,observed.memory],[-1,evidence],mode);
  const h=a.handle();
  const denied=port.decide(a,{...request,...h},{...facts,...h});
  assert.deepEqual([denied.exit,denied.memory],[-1,evidence],mode);
  assert.equal(port.run(decision.ticket,"unverified",facts).exit,-1);
  assert.equal(port.cancel(decision.ticket).exit,-1);
  assert.equal(port.close(),1);
  const restart=createAccessPort(db,profile(),1);
  const again=restart.inspect();
  assert.deepEqual([again.exit,again.memory],[-1,evidence],mode);
  const verify=new DatabaseSync(db,{readOnly:true});
  assert.deepEqual({...verify.prepare("SELECT state,cost FROM charges").get()},{state:1,cost:page});
  verify.close();
 }
 return;
});

test("a different totals definition cannot hide an outstanding page on restart",async t=>{
 // A separate synthetic writer uses an incompatible layout with the same columns.
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("import.meta.url",JSON.stringify(url.href));
 const original="sum(cost) AS used, sum(n) AS active";
 assert.equal(source.split(original).length,2);
 const writer=source.replace(original,"sum(n)*4096 AS used, sum(n) AS active");
 const api=await import("data:text/javascript;base64,"+Buffer.from(writer).toString("base64"));
 const root=path(),db=join(root,"ledger"),limits={cap:page*2,slots:2};
 const initial=api.createAccessPort(db,profile(limits),0);
 const owner=api.createOwner(join(root,"audit"),1,1,1,initial);
 const h=owner.handle();
 assert.equal(initial.decide(owner,{...fields,...h,bytes:page+1},{...acl,...h}).charge,page*2);
 assert.equal(owner.close(),1);
 assert.equal(initial.close(),1);
 const next=createAccessPort(db,profile(limits),1);
 t.after(()=>next.close());
 const result=next.inspect();
 assert.deepEqual([result.exit,result.memory],[-1,-1],JSON.stringify(result));
 const read=new DatabaseSync(db,{readOnly:true});
 t.after(()=>read.close());
 assert.equal(read.prepare("SELECT epoch FROM controller").get().epoch,1);
 assert.deepEqual({...read.prepare("SELECT cost,state FROM charges").get()},{cost:page*2,state:1});
 return;
});

for(const side of ["budget","issuer"]){
 test("unexpected "+side+" definition blocks live changes and recovery",t=>{
  const {port,a,request,facts,db,file,latest}=issue(t);
  const held=port.decide(a,request,facts);
  assert.equal(held.charge,page);
  const other=new DatabaseSync(side==="budget"?db:db+".issuer");
  other.exec("CREATE VIEW extra AS SELECT 1 AS incompatible");
  other.close();
  const state=port.inspect();
  assert.deepEqual([state.exit,state.memory],[-1,-1],side);
  assert.equal(verifyJournal(file,latest),false);
  assert.equal(port.cancel(held.ticket).exit,-1);
  const h=a.handle();
  const refused=port.decide(a,{...request,...h},{...facts,...h});
  assert.deepEqual([refused.exit,refused.memory],[-1,-1],side);
  assert.equal(port.close(),1);
  const again=createAccessPort(db,profile(),1);
  t.after(()=>again.close());
  const result=again.inspect();
  assert.deepEqual([result.exit,result.memory],[-1,-1],side);
  const read=new DatabaseSync(db,{readOnly:true});
  t.after(()=>read.close());
  assert.equal(read.prepare("SELECT epoch FROM controller").get().epoch,1);
  assert.deepEqual({...read.prepare("SELECT cost,state FROM charges").get()},{cost:page,state:1});
  return;
 });
}

test("a missing live proof table withholds as UNKNOWN before reading the charge",t=>{
 const {port,db,a,request,facts}=issue(t);
 const held=port.decide(a,request,facts);
 assert.equal(held.charge,page);
 const other=new DatabaseSync(db);
 other.exec("ALTER TABLE ledger_proof RENAME TO prior_proof");
 other.close();
 const result=port.inspect();
 assert.deepEqual([result.exit,result.memory],[-1,0]);
 assert.equal(port.cancel(held.ticket).exit,-1);
 return;
});

test("two controllers contest the same predecessor and only one can reserve the last page",{timeout:20000},async t=>{
 const db=join(path(),"ledger"),limits={cap:2*page,slots:2};
 const old=createAccessPort(db,profile(limits),0);
 const first=createOwner(join(path(),"first"),1,1,1,old);
 t.after(()=>{first.close();return old.close();});
 const h=first.handle();
 const pending=old.decide(first,{...fields,...h,bytes:1},{...acl,...h});
 assert.equal(pending.charge,page);
 const url=new URL("../../host/owner.mjs",import.meta.url).href;
 const script=`
  import {createAccessPort,createOwner} from ${JSON.stringify(url)};
  process.once("message",({db,limits,journal,fields,acl})=>{
   const port=createAccessPort(db,limits,1);
   const seen=port.inspect();
   if(seen.exit!==1)return process.send([seen.exit,seen.memory],()=>process.disconnect());
   const blocked=createOwner(journal+".old",2,1,1,port);
   const old=blocked.handle();
   const attempt=port.decide(blocked,{...fields,...old,bytes:1},{...acl,...old});
   if(attempt.exit!==-1||attempt.memory!==-1||port.inspect().issued!==1)return process.exit(41);
   if(blocked.close()!==1)return process.exit(42);
   const owner=createOwner(journal,2,2,1,port);
   const h=owner.handle();
   const held=port.decide(owner,{...fields,...h,bytes:1},{...acl,...h});
   const report=[held.exit,held.charge,port.inspect()];
   owner.close();
   port.close();
   return process.send(report,()=>process.disconnect());
  });
  process.send("ready");`;
 const contenders=[1,2].map(()=>{
  const child=spawn(process.execPath,["--input-type=module","-e",script],
   {env:{},stdio:["ignore","ignore","pipe","ipc"],timeout:12000,killSignal:"SIGKILL"});
  let reply=[],errors="";
  child.stderr.on("data",chunk=>{errors+=chunk.toString().slice(0,512);return;});
  const ready=new Promise(resolve=>{
   child.once("message",m=>resolve(m==="ready"));
   child.once("close",()=>resolve(false));
   return;
  });
  child.on("message",m=>{if(Array.isArray(m))reply=m;return;});
  const done=new Promise(resolve=>{child.once("close",code=>resolve({code,reply,errors}));return;});
  return {child,ready,done};
 });
 assert.deepEqual(await Promise.all(contenders.map(c=>c.ready)),[true,true]);
 for(const {child} of contenders)child.send({db,limits:profile(limits),journal:join(path(),"audit"),fields,acl});
 const results=await Promise.all(contenders.map(c=>c.done));
 for(const result of results)assert.equal(result.code,0,result.errors);
 const reports=results.map(r=>r.reply).sort((a,b)=>a[0]-b[0]);
 assert.deepEqual(reports,[[-1,-1],[1,page,{epoch:2,used:page*2,active:2,issued:2,quarantined:1,exit:1}]]);
 assert.equal(old.cancel(pending.ticket).exit,-1);
 const after=createAccessPort(db,profile(limits),2);
 t.after(()=>after.close());
 assert.deepEqual(after.inspect(),{epoch:3,used:page*2,active:2,issued:2,quarantined:2,exit:1});
 const third=createOwner(join(path(),"third"),3,3,1,after);
 t.after(()=>third.close());
 const key=third.handle();
 assert.equal(after.decide(third,{...fields,...key,bytes:1},{...acl,...key}).exit,-1);
 return;
});

test("neither half of a legacy proof can be adopted on restart",()=>{
 for(const side of ["",".issuer"]){
  const ledger=join(path(),"budget");
  assert.equal(createAccessPort(ledger,profile(),0).close(),1);
  const legacy=new DatabaseSync(ledger+side);
  legacy.exec("ALTER TABLE ledger_proof RENAME TO prior_proof");
  legacy.close();
  const result=createAccessPort(ledger,profile(),1).inspect();
  assert.deepEqual([result.exit,result.memory],[-1,0]);
 }
 return;
});

test("a failed second proof write rolls back a debit without consuming the generation",async t=>{
 // Isolate a storage fault in memory. The actual adapter has no override.
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("import.meta.url",JSON.stringify(url.href));
 const before="UPDATE issuer.ledger_proof SET digest=? WHERE id=1";
 assert.equal(source.split(before).length,2);
 const fault=source.replace(before,before+" AND (SELECT count(*) FROM main.charges)=0");
 const api=await import("data:text/javascript;base64,"+Buffer.from(fault).toString("base64"));
 const db=join(path(),"ledger");
 const port=api.createAccessPort(db,profile(),0);
 const a=api.createOwner(join(path(),"refusal"),1,3,1,port);
 t.after(()=>{a.close();return port.close();});
 const h=a.handle();
 assert.equal(port.inspect().exit,1);
 const result=port.decide(a,{...fields,...h,bytes:1},{...acl,...h});
 assert.equal(result.exit,-1);
 assert.equal(Object.hasOwn(result,"ticket"),false);
 assert.deepEqual(a.handle(),h);
 assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,issued:0,quarantined:0,exit:1});
 const next=createAccessPort(db,profile(),1);
 t.after(()=>next.close());
 assert.deepEqual(next.inspect(),{epoch:2,used:0,active:0,issued:0,quarantined:0,exit:1});
 return;
});

test("issuer without explicit journal state cannot resume or mint another epoch",()=>{
 const db=join(path(),"ledger");
 assert.equal(createAccessPort(db,profile(),0).close(),1);
 const issuer=new DatabaseSync(db+".issuer");
 issuer.exec("ALTER TABLE head RENAME COLUMN journal_state TO unavailable_state");
 issuer.close();
 assert.equal(createAccessPort(db,profile(),1).inspect().exit,-1);
 return;
});

test("exhaustive witness domain, epoch exhaustion and adversarial mutants",async t=>{
 const bytes=await buildWitness();
 assert.deepEqual(bytes,readFileSync(new URL("../../wasm/owner_witness.wasm",import.meta.url)));
 const g=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const choices=[1,0,-1,-128,-2,2,2147483647,-2147483648];
 let cells=0,allows=0;
 for(const active of choices)for(const bound of choices)for(const length of choices)
 for(const tail of choices)for(const contents of choices){
  const facts=[bound,length,tail,contents];
  const expected=facts.includes(-1)?-1:active===1&&facts.every(x=>x===1)?1:0;
  const got=g.ownerWitnessK3(active,...facts);
  assert.equal(got,expected);
  assert.equal(g.ownerWitnessExit(got),expected===1?1:-1);
  if(got===1)allows++;
  cells++;
 }
 assert.deepEqual([cells,allows],[32768,1]);
 const epochs=[...choices,2147483645,2147483646];
 for(const observed of epochs)for(const latest of epochs)for(const known of choices){
  const expected=known!==1||latest<0?0:observed!==latest||latest>=2147483646?-1:1;
  assert.equal(g.ownerEpochK3(observed,latest,known),expected);
 }
 const source=witnessSource();
 const controls=[
  ["observed != latest","observed == latest","ownerEpochK3",[0,1,1]],
  ["latest >= 2147483646","latest > 2147483646","ownerEpochK3",[2147483646,2147483646,1]],
  ["if count != 1","if count == -1","ownerWitnessK3",[1,1,0,1,1]],
  ["if link != 1","if link == -1","ownerWitnessK3",[1,1,1,0,1]],
  ["if content != 1","if content == -1","ownerWitnessK3",[1,1,1,1,0]],
  ["_ => return -1","_ => return 1","ownerWitnessExit",[0]]
 ];
 for(const [old,replacement,key,args] of controls){
  assert.equal(source.split(old).length,2);
  const mutant=await compile(source.replace(old,replacement),"owner-witness.fungi");
  assert.notEqual(mutant.exports[key](...args),g[key](...args));
 }
 t.diagnostic(JSON.stringify({cells,allows,epochs:800,badAllows:0,traps:0,caught:controls.length}));
});

test("recovery evidence binds current epochs and preserves denial through missing facts",async t=>{
 const {buildRecovery,recoverySource}=await import("../../wasm/recovery.mjs");
 const source=recoverySource(),file="owner-recovery.fungi";
 const built=await compile(source,file),gate=built.exports;
 assert.deepEqual(built.wasm,await buildRecovery());
 assert.deepEqual(built.wasm,readFileSync(new URL("../../wasm/owner_recovery.wasm",import.meta.url)));
 const codes=[-128,-1,0,1,2],edges=[-2147483648,-128,-1,0,1,2,2147483645,2147483646,2147483647];
const epoch=(a,b)=>{
 if(Math.max(a,b)>=2147483646)return -1;
 if(Math.min(a,b)<1)return 0;
 return a===b?1:-1;
};
let pairs=0,cells=0,allows=0;
for(const a of edges)for(const b of edges){
 assert.equal(gate.recoveryEpochEvidence(a,b),epoch(a,b));
 pairs++;
 continue;
}
for(const [a,b] of [[1,1],[1,2],[1,0],[2147483646,2147483646]]){
 for(let i=0;i<5**7;i++){
  const facts=Array.from({length:7},(_,j)=>codes[Math.floor(i/(5**j))%5]);
  const values=[epoch(a,b),...facts];
  const expected=values.includes(-1)?-1:values.every(x=>x===1)?1:0;
  const seen=gate.recoveryK3(a,b,...facts);
  assert.equal(seen,expected);
  for(const grant of codes){
   const exit=gate.recoveryExit(a,b,...facts,grant);
   assert.equal(exit,expected===1&&grant===1?1:-1);
   cells++;
   allows+=Number(exit===1);
   continue;
  }
  continue;
 }
}
for(const v of edges)for(const g of edges){
 assert.equal(gate.recoveryExit(1,1,v,1,1,1,1,1,1,g),v===1&&g===1?1:-1);
 continue;
}
assert.equal(allows,1);
t.diagnostic(JSON.stringify({pairs,cells,allows,badAllows:0,traps:0,exitEdges:81}));
const controls=[];
const all=[1,1,1,1,1,1,1];
function change(name,before,after,expected){
 assert.equal(source.split(before).length,2);
 controls.push({name,changed:source.replace(before,after),expected});
 return;
}
for(const [i,fact] of ["issuer","binding","journal","charges","sealed","exclusive","fresh"].entries()){
 const unknown=all.slice();
 unknown[i]=0;
 const tail=fact==="fresh";
 change(fact+" missing","if "+fact+(tail?" == 1":" != 1"),"if "+fact+(tail?" >= 0":" < 0"),e=>e.recoveryK3(1,1,...unknown)===1);
 const conflict=all.slice();
 conflict[i]=-1;
 conflict[(i+1)%7]=0;
 change(fact+" conflict","if "+fact+" == -1","if "+fact+" == -2",e=>e.recoveryK3(1,1,...conflict)===0);
 continue;
}
change("older epoch","ledgerEpoch != externalEpoch","ledgerEpoch > externalEpoch",e=>e.recoveryK3(1,2,...all)===1);
change("missing authority","match actionEvidence","match observation",e=>e.recoveryExit(1,1,...all,0)===1);
change("wildcard","_ => return -1","_ => return 1",e=>e.recoveryExit(1,1,...all,-1)===1);
change("uncertainty","ambig: { return 0 }","ambig: { return 1 }",e=>e.recoveryK3(0,1,...all)===1);
for(const row of controls){
 assert.equal(row.expected(gate),false,row.name);
 const altered=(await compile(row.changed,file)).exports;
 assert.equal(row.expected(altered),true,row.name);
 continue;
}
assert.equal(controls.length,18);
return t.diagnostic(JSON.stringify({caught:controls.length,total:18}));
});
