import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,chmodSync,writeSync,openSync,closeSync,lstatSync} from "node:fs";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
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
 const code=readFileSync(url,"utf8").replaceAll("\r","").replaceAll("import.meta.url",JSON.stringify(url.href))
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
