import {withSimulatedDispatch} from "./simulated-dispatch.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync,mkdtempSync,chmodSync,writeSync,openSync,closeSync,lstatSync} from "node:fs";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {spawnSync} from "node:child_process";
import {renameSync} from "node:fs";
import {tmpdir} from "node:os";
import {createOwner,createAccessPort} from "../../host/owner.mjs";

const page=4096,full=67108864;
const path=()=>mkdtempSync(join(tmpdir(),"live-pair-"));
const profile=()=>({page,cap:full,applicable:full,outside:0,slots:2,measured:1,expires:Date.now()+30000});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};


function pending(t){
 const root=path(),file=join(root,"budget"),port=createAccessPort(file,profile(),0);
 const a=createOwner(join(root,"first"),1,1,1,port);
 const b=createOwner(join(root,"second"),1,2,1,port);
 t.after(()=>{a.close();b.close();return port.close();});
 const first=a.handle(),second=b.handle(),facts={...acl,...first};
 const decision=port.decide(a,{...fields,...first,bytes:1},facts);
 assert.equal(decision.exit,1);
 const {ticket}=decision;
 const again=a.handle();
 const debit=()=>port.decide(a,{...fields,...again,bytes:1},{...acl,...again});
 const another=()=>port.decide(b,{...fields,...second,bytes:1},{...acl,...second});
 const dispatch=()=>port.run(ticket,"no-worker",facts);
 const cancel=()=>port.cancel(ticket);
 assert.equal(dispatch().reason,"PLATFORM");
 return {file,port,debit,another,dispatch,cancel,ticket};
}

function unchanged(file){
 const budget=new DatabaseSync(file,{readOnly:true});
 const rows=budget.prepare("SELECT state,cost FROM charges LIMIT 2").all();
 budget.close();
 assert.equal(rows.length,1);
 return assert.deepEqual({...rows[0]},{state:1,cost:page});
}

function refusal(result,evidence){
 assert.equal(Object.hasOwn(result,"ticket"),false);
 return assert.deepEqual([result.exit,result.memory],[-1,evidence]);
}

function stopped(session,evidence){
 const {port,dispatch,another,cancel,file}=session;
 const result=dispatch();
 assert.equal(result.cleanup,"HELD");
 refusal(result,evidence);
 refusal(another(),evidence);
 refusal(cancel(),evidence);
 refusal(port.inspect(),evidence);
 return unchanged(file);
}

function restart(session){
 const {file,port,ticket}=session;
 assert.equal(port.close(),1);
 const next=createAccessPort(file,profile(),1);
 assert.deepEqual(next.inspect(),{exit:1,epoch:2,issued:1,used:page,active:1,quarantined:1});
 assert.equal(next.cancel(ticket).exit,-1);
 return assert.equal(next.close(),1);
}

for(const side of ["budget","issuer"]){
 const store=file=>side==="budget"?file:file+".issuer";
 for(const evidence of [0,-1]){
  test(side+" proof "+evidence+" stops all owners even after the bytes return",t=>{
   for(const entry of ["inspect","dispatch","debit","cancel"]){
    const session=pending(t);
    const other=new DatabaseSync(store(session.file));
    const saved=other.prepare("SELECT digest FROM ledger_proof WHERE id=1").get().digest;
    const set=other.prepare("UPDATE ledger_proof SET digest=? WHERE id=1");
    const bad=evidence===0?"":(saved.startsWith("a")?"b":"a")+saved.slice(1);
    assert.equal(set.run(bad).changes,1);
    const seen=entry==="inspect"?session.port.inspect():session[entry]();
    assert.equal(set.run(saved).changes,1);
    other.close();
    refusal(seen,evidence);
    stopped(session,evidence);
    restart(session);
   }
   return;
  });
 }
 test(side+" growth past 16 MiB withholds before the next debit",t=>{
  const session=pending(t),name=store(session.file);
  const fd=openSync(name,"r+");
  assert.equal(writeSync(fd,Buffer.of(0),0,1,16777216),1);
  closeSync(fd);
  assert.equal(lstatSync(name).size,16777217);
  refusal(session.port.inspect(),0);
  stopped(session,0);
  assert.equal(session.port.close(),1);
  return refusal(createAccessPort(session.file,profile(),1).inspect(),0);
 });
 if(process.platform==="linux"){
  test(side+" permissions must stay private throughout the session",t=>{
   for(const mode of [0o640,0o1600]){
    const session=pending(t),name=store(session.file);
    chmodSync(name,mode);
    assert.equal(lstatSync(name).mode&0o7777,mode);
    const seen=session.port.inspect();
    const reboot=createAccessPort(session.file,profile(),1);
    const checked=reboot.inspect();
    reboot.close();
    chmodSync(name,0o600);
    refusal(seen,0);
    refusal(checked,0);
    stopped(session,0);
    restart(session);
   }
   return;
  });
 }
}

// Faults in a private copy only. Use the actual SQLite proof and transactions.
// Replace the worker with a counted receipt so no child process can run.
async function interrupt(at){
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const code=withSimulatedDispatch(readFileSync(url,"utf8").replaceAll("\r","")).replaceAll("import.meta.url",JSON.stringify(url.href))
  .replace("const fd=openWorker(path);",'const fd=openSync(new URL('+JSON.stringify(url.href)+'),"r");')
  .replace("const memory=assess({chunk,used:s.used,ceiling:cap,active:s.active,chunks:slots});",
   'const memory=assess({chunk,used:s.used,ceiling:cap,active:s.active,chunks:slots});fault("assessed");')
  .replace('  tickets.delete(ticket);\n  if(!fresh())','  tickets.delete(ticket);\n  fault("charged");\n  if(!fresh())')
  .replace(/const result=spawnSync\("\/proc\/self\/fd\/3",quote,[\s\S]*?\}\);/,[
   'probe.calls++;',
   'fault("receipt");',
   'const reply=quote.join(" ");',
   'const result={status:0,stderr:"",stdout:"BACKED "+reply+"\\nCLEANED "+reply+"\\n"};'
  ].join("\n"));
 assert.equal(code.includes("spawnSync("),false);
 assert.equal(code.includes("openWorker(path);"),false);
 assert.ok(code.includes('fault("'+at+'")'));
 const injected=[
  'export const probe={calls:0,changes:0};',
  'function fault(point){',
  ' if(point!=='+JSON.stringify(at)+')return;',
  ' const db=new DatabaseSync(probe.file);',
  ' const before=db.prepare("SELECT digest FROM ledger_proof WHERE id=1").get().digest;',
  ' const after=(before.startsWith("a")?"b":"a")+before.slice(1);',
  ' probe.changes+=db.prepare("UPDATE ledger_proof SET digest=? WHERE id=1").run(after).changes;',
  ' db.close();',
  ' return;',
  '}'
 ].join("\n");
 return await import("data:text/javascript;base64,"+Buffer.from(injected+"\n"+code).toString("base64"));
}

for(const at of ["assessed","charged","receipt"]){
 test("loss of paired proof at "+at+" withholds the result and any refund",async t=>{
  const api=await interrupt(at);
  const file=join(path(),"paired");
  api.probe.file=file+".issuer";
  const port=api.createAccessPort(file,profile(),0);
  const owner=api.createOwner(join(path(),"journal"),1,1,1,port);
  t.after(()=>{owner.close();return port.close();});
  const key=owner.handle(),facts={...acl,...key};
  const result=port.decide(owner,{...fields,...key,bytes:1},facts);
  function checkOutcome(){
   if(at==="assessed"){
    refusal(result,-1);
    return assert.deepEqual(owner.handle(),key);
   }
   assert.equal(result.exit,1);
   const dispatch=port.run(result.ticket,"synthetic",facts);
   refusal(dispatch,-1);
   assert.equal(dispatch.cleanup,"HELD");
   return assert.equal(port.cancel(result.ticket).exit,-1);
  }
  checkOutcome();
  assert.equal(api.probe.changes,1);
  assert.equal(api.probe.calls,Number(at==="receipt"));
  refusal(port.inspect(),-1);
  const budget=new DatabaseSync(file,{readOnly:true});
  const rows=budget.prepare("SELECT state,cost FROM charges LIMIT 2").all();
  budget.close();
  return assert.deepEqual(rows.map(r=>[r.state,r.cost]),at==="assessed"?[]:[[2,page]]);
 });
}

// Restore only disposable fixtures, in place, with no open transaction.
// A consistent earlier pair passes self-verification on both sides.
function capture(file,...journals){
 const saved=[file,file+".issuer",...journals].map(name=>[name,readFileSync(name)]);
 return ()=>{
  for(const [name,bytes] of saved){
   writeFileSync(name,bytes);
   assert.deepEqual(readFileSync(name),bytes);
   continue;
  }
  return;
 };
}

test("continuity rejects two matching stores that lost a live charge",t=>{
 for(const first of ["inspect","reserve","dispatch","cancel","reopen"]){
  const file=join(path(),"budget"),port=createAccessPort(file,profile(),0);
  const a=createOwner(join(path(),"first"),1,1,1,port);
  const b=createOwner(join(path(),"second"),1,2,1,port);
  const c=createOwner(join(path(),"third"),1,3,1,port);
  t.after(()=>{a.close();b.close();c.close();return port.close();});
  const before=capture(file);
  const handles=new Map([[a,a.handle()],[b,b.handle()],[c,c.handle()]]);
  const reserve=owner=>{
   const h=handles.get(owner);
   return port.decide(owner,{...fields,...h,bytes:1},{...acl,...h});
  };
  const facts={...acl,...a.handle()},decision=reserve(a);
  assert.equal(decision.exit,1);
  const latest=capture(file),{ticket}=decision;
  const operations={
   inspect:()=>port.inspect(),reserve:()=>reserve(b),
   dispatch:()=>port.run(ticket,"no-worker",facts),cancel:()=>port.cancel(ticket),
   reopen:()=>{
    const competing=createAccessPort(file,profile(),1);
    const seen=competing.inspect();
    competing.close();
    return seen;
   }
  };
  before();
  refusal(operations[first](),-1);
  const reader=new DatabaseSync(file,{readOnly:true});
  assert.equal(reader.prepare("SELECT count(*) AS n FROM charges").get().n,0);
  reader.close();
  refusal(port.inspect(),-1);
  latest();
  // A failed journal read disables that owner. Check a fresh sibling too.
  if(first==="reserve")refusal(reserve(b),0);
  refusal(reserve(c),-1);
  for(const op of ["inspect","dispatch","cancel"]){
   refusal(operations[op](),-1);
   continue;
  }
  unchanged(file);
  restart({file,port,ticket});
  continue;
 }
 return;
});

test("continuity rejects an earlier journal even with both matching anchors restored",t=>{
 const file=join(path(),"ledger"),log=join(path(),"journal");
 const port=createAccessPort(file,profile(),0),a=createOwner(log,1,1,1,port);
 t.after(()=>{a.close();return port.close();});
 const request={...fields,...a.handle(),bytes:1};
 assert.equal(a.consume({...request,generation:2}),-1);
 assert.equal(a.anchor().count,1);
 const prior=capture(file,log);
 assert.equal(a.consume({...request,generation:3}),-1);
 assert.equal(a.anchor().count,2);
 const latest=capture(file,log);
 prior();
 refusal(port.inspect(),-1);
 assert.equal(port.close(),1);
 refusal(createAccessPort(file,profile(),1).inspect(),-1);
 latest();
 const recovered=createAccessPort(file,profile(),1);
 assert.equal(recovered.inspect().epoch,2);
 return assert.equal(recovered.close(),1);
});

test("continuity prevents duplicate epoch issue after both stores roll back",t=>{
 const file=join(path(),"ledger"),first=createAccessPort(file,profile(),0);
 assert.equal(first.inspect().epoch,1);
 const earlier=capture(file);
 const next=createAccessPort(file,profile(),1);
 t.after(()=>{first.close();return next.close();});
 assert.equal(next.inspect().epoch,2);
 const current=capture(file);
 earlier();
 refusal(createAccessPort(file,profile(),1).inspect(),-1);
 refusal(first.inspect(),-1);
 current();
 assert.equal(next.inspect().epoch,2);
 const third=createAccessPort(file,profile(),2);
 assert.equal(third.inspect().epoch,3);
 return assert.equal(third.close(),1);
});

async function privatePair(from,to){
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=withSimulatedDispatch(readFileSync(url,"utf8").replaceAll("\r","")).replaceAll("import.meta.url",JSON.stringify(url.href));
 assert.equal(source.split(from).length,2);
 const changed=source.replace(from,to);
 assert.notEqual(changed,source);
 return await import("data:text/javascript;base64,"+Buffer.from(changed).toString("base64"));
}

test("continuity withholds missing live evidence and never evicts a closed store to make room",async t=>{
 const lost=await privatePair("proof.compare(committedPairs.get(store),epoch)","proof.compare({},epoch)");
 const silent=lost.createAccessPort(join(path(),"missing"),profile(),0);
 t.after(()=>silent.close());
 refusal(silent.inspect(),0);
 const bounded=await privatePair("committedPairs.size+1,MAX,1","committedPairs.size+1,2,1");
 const first=join(path(),"first"),second=join(path(),"second"),third=join(path(),"third");
 for(const name of [first,second]){
  const port=bounded.createAccessPort(name,profile(),0);
  assert.equal(port.inspect().epoch,1);
  assert.equal(port.close(),1);
  continue;
 }
 const denied=bounded.createAccessPort(third,profile(),0);
 assert.equal(denied.inspect().exit,-1);
 assert.equal(existsSync(third)||existsSync(third+".issuer"),false);
 const open=bounded.createAccessPort(first,profile(),1);
 assert.equal(open.inspect().epoch,2);
 return assert.equal(open.close(),1);
});

test("continuity detects changes to live comparison, recovery and epoch ordering",async t=>{
 const variants=[
  ["discard live record","proof.compare(committedPairs.get(store),epoch)","proof.observe()",false],
  ["forget on reopen","return proof.compare(known,head.epoch);","return proof.observe();",true],
  ["accept earlier epoch","k3LifeGeneration(known.epoch,head.epoch,1)","k3LifeGeneration(head.epoch,known.epoch,1)",true],
  ["ignore retained digest","sameSha256Hex(observed,expected)","sameSha256Hex(observed,observed)",false]
 ];
 for(const [name,from,to,reopen] of variants){
  const api=await privatePair(from,to);
  const file=join(path(),"budget"),port=api.createAccessPort(file,profile(),0);
  const previous=capture(file);
  const owner=api.createOwner(join(path(),"journal"),1,1,1,port);
  t.after(()=>{owner.close();return port.close();});
  const h=owner.handle();
  assert.equal(port.decide(owner,{...fields,...h,bytes:1},{...acl,...h}).exit,1);
  assert.equal(port.inspect().used,page);
  if(reopen){
   const second=api.createAccessPort(file,profile(),1);
   assert.equal(second.inspect().epoch,2);
   assert.equal(second.close(),1);
  }
  previous();
  const corrupt=reopen?api.createAccessPort(file,profile(),1):port;
  const seen=corrupt.inspect();
  if(reopen)refusal(seen,-1);
  if(!reopen)assert.deepEqual([seen.exit,seen.epoch,seen.used],[1,1,0],name);
  const closed=corrupt.close();
  if(reopen)assert.equal(closed.exit,-1);
  if(!reopen)assert.equal(closed,1);
  continue;
 }
 return t.diagnostic(JSON.stringify({caught:variants.length,controls:variants.map(x=>x[0])}));
});

// Every restart uses a new module instance in a fresh process. Its only
// inputs are the disposable file name, the profile and a predecessor.
function reopenChild(file,previous){
 const url=new URL("../../host/owner.mjs",import.meta.url).href;
 const code=[
  'import {readFileSync} from "node:fs";',
  'const {url,file,previous,limits}=JSON.parse(readFileSync(0,"utf8"));',
  'const {createAccessPort}=await import(url);',
  'const port=createAccessPort(file,limits,previous);',
  'console.log(JSON.stringify(port.inspect()));',
  'port.close();'
 ].join("\n");
 const result=spawnSync(process.execPath,["--input-type=module","-e",code],
  {input:JSON.stringify({url,file,previous,limits:profile()}),env:{},encoding:"utf8",timeout:12000,maxBuffer:8192,windowsHide:true});
 assert.equal(result.status,0,result.stderr);
 return JSON.parse(result.stdout);
}

test("restart record prevents reissuing an epoch after a coordinated rollback",()=>{
 const file=join(path(),"budget"),first=createAccessPort(file,profile(),0);
 assert.equal(first.inspect().epoch,1);
 assert.equal(first.close(),1);
 const previous=capture(file);
 assert.equal(reopenChild(file,1).epoch,2);
 const latest=capture(file);
 previous();
 const snapshot=[file,file+".issuer"].map(f=>readFileSync(f));
 refusal(reopenChild(file,1),-1);
 assert.deepEqual([file,file+".issuer"].map(f=>readFileSync(f)),snapshot);
 latest();
 return assert.equal(reopenChild(file,2).epoch,3);
});

test("restart record preserves the last charge and the entire refusal history",()=>{
 for(const event of ["charge","journal"]){
  const root=path(),log=join(root,"first"),file=join(root,"ledger");
  const port=createAccessPort(file,profile(),0),owner=createOwner(log,1,1,1,port);
  const h=owner.handle(),request={...fields,...h,bytes:1};
  assert.equal(owner.consume({...request,generation:2}),-1);
  const earlier=capture(file,log);
  if(event==="journal"){
   assert.equal(owner.consume({...request,generation:3}),-1);
   assert.equal(owner.anchor().count,2);
  }
  if(event==="charge")assert.equal(port.decide(owner,request,{...acl,...h}).exit,1);
  assert.equal(owner.close(),1);
  assert.equal(port.close(),1);
  const latest=capture(file,log);
  earlier();
  refusal(reopenChild(file,1),-1);
  latest();
  const seen=reopenChild(file,1);
  assert.deepEqual([seen.exit,seen.epoch,seen.quarantined,seen.used],[1,2,Number(event==="charge"),event==="charge"?page:0]);
  continue;
 }
 return;
});

test("restart record loss withholds without recreating a missing file",()=>{
 const file=join(path(),"ledger"),record=file+".recovery";
 const port=createAccessPort(file,profile(),0);
 assert.equal(port.inspect().epoch,1);
 port.close();
 const before=[file,file+".issuer"].map(f=>readFileSync(f));
 if(existsSync(record))renameSync(record,record+".away");
 refusal(reopenChild(file,1),0);
 assert.equal(existsSync(record),false);
 return assert.deepEqual([file,file+".issuer"].map(f=>readFileSync(f)),before);
});

test("restart record detects corruption, truncation, replacement and an interrupted seal",()=>{
 for(const mode of ["corrupt","short","replace","old-record","old-pair"]){
  const file=join(path(),"ledger"),record=file+".recovery",one=createAccessPort(file,profile(),0);
  assert.equal(one.inspect().epoch,1);
  one.close();
  const early=capture(file),oldRecord=readFileSync(record);
  assert.equal(reopenChild(file,1).epoch,2);
  const stable=[file,file+".issuer"].map(f=>readFileSync(f));
  if(mode==="corrupt"){
   const changed=readFileSync(record);
   changed[40]=changed[40]===0x61?0x62:0x61;
   writeFileSync(record,changed);
  }
  if(mode==="short")writeFileSync(record,oldRecord.subarray(0,131));
  if(mode==="replace"){
   const bytes=readFileSync(record);
   renameSync(record,record+".original");
   writeFileSync(record,bytes,{flag:"wx",mode:0o600});
  }
  if(mode==="old-record")writeFileSync(record,oldRecord);
  if(mode==="old-pair")early();
  const before=[file,file+".issuer",record].map(f=>readFileSync(f));
  const seen=reopenChild(file,mode==="old-pair"?1:2);
  assert.deepEqual([seen.exit,seen.memory],[-1,-1],mode);
  assert.deepEqual([file,file+".issuer",record].map(f=>readFileSync(f)),before);
  if(mode!=="old-pair")assert.deepEqual(before.slice(0,2),stable);
  continue;
 }
 return;
});

test("restart record publishes before commit and refuses an interrupted transaction",()=>{
 const file=join(path(),"ledger"),port=createAccessPort(file,profile(),0);
 assert.equal(port.inspect().epoch,1);
 port.close();
 const pair=[file,file+".issuer"].map(f=>readFileSync(f));
 const record=readFileSync(file+".recovery");
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("import.meta.url",JSON.stringify(url.href));
 const anchor='  db.exec("COMMIT");\n  committedPairs.set(store,mark);';
 assert.equal(source.split(anchor).length,2);
 const altered=source.replace(anchor,'  process.exit(71);\n  committedPairs.set(store,mark);');
 const code='const {createAccessPort}=await import('+JSON.stringify("data:text/javascript;base64,"+Buffer.from(altered).toString("base64"))+');createAccessPort('+JSON.stringify(file)+','+JSON.stringify(profile())+',1);';
 const child=spawnSync(process.execPath,["--input-type=module"],
  {input:code,env:{},timeout:12000,encoding:"utf8",maxBuffer:8192,windowsHide:true});
 assert.equal(child.status,71,child.stderr);
 assert.notDeepEqual(readFileSync(file+".recovery"),record);
 assert.deepEqual([file,file+".issuer"].map(f=>readFileSync(f)),pair);
 const before=[file,file+".issuer",file+".recovery"].map(f=>readFileSync(f));
 refusal(reopenChild(file,1),-1);
 assert.deepEqual([file,file+".issuer",file+".recovery"].map(f=>readFileSync(f)),before);
 return;
});

test("restart record cannot attest to its own complete rollback",()=>{
 const file=join(path(),"ledger"),one=createAccessPort(file,profile(),0);
 assert.equal(one.inspect().epoch,1);
 one.close();
 const saved=capture(file,file+".recovery");
 assert.equal(reopenChild(file,1).epoch,2);
 saved();
 const replay=reopenChild(file,1);
 assert.deepEqual([replay.exit,replay.epoch],[1,2]);
 return;
});
