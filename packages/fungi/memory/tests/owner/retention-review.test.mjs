import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readdirSync, statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

// Same synthetic request as budget.test.mjs. Never dispatch a worker.
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

test("M03 M08 M18 M19 consumed tickets and unresolved reservations across two epochs",t=>{
 const folder=mkdtempSync(join(tmpdir(),"retention-review-"));
 const db=join(folder,"controller.db");
 const page=4096;
 const profile=()=>({page,cap:page,applicable:page,outside:0,slots:1,measured:1,expires:Date.now()+55000});
 const port=createAccessPort(db,profile(),0);
 t.after(()=>port.close());
 const owner=createOwner(join(folder,"journal"),1,4,1,port);
 t.after(()=>owner.close());
 const sample=()=>readdirSync(folder).reduce((n,name)=>n+statSync(join(folder,name)).size,0);
 const request=h=>port.decide(owner,{...fields,...h,bytes:1},{...acl,...h});
 const consumed=[];
 const start=sample();
 for(let i=0;i<256;i++){
  const h=owner.handle();
  assert.deepEqual(h,{owner:1,allocation:4,generation:i+1});
  const receipt=request(h);
  assert.equal(receipt.exit,1);
  assert.equal(receipt.charge,page);
  assert.equal(port.cancel(receipt.ticket).exit,1);
  assert.equal(port.cancel(receipt.ticket).exit,-1);
  consumed.push(receipt.ticket);
 }
 const settled=sample();
 assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,issued:256,quarantined:0,exit:1});
 const pending=request(owner.handle());
 assert.equal(pending.exit,1);
 for(const ticket of consumed)assert.equal(port.cancel(ticket).exit,-1);
 assert.equal(port.inspect().used,page);
 const successor=createAccessPort(db,profile(),1);
 t.after(()=>successor.close());
 assert.equal(port.cancel(pending.ticket).exit,-1);
 assert.equal(successor.cancel(pending.ticket).exit,-1);
 const locked={epoch:2,used:page,active:1,issued:257,quarantined:1,exit:1};
 assert.deepEqual(successor.inspect(),locked);
 const second=createOwner(join(folder,"next"),2,4,1,successor);
 t.after(()=>second.close());
 const current=second.handle();
 assert.equal(successor.decide(second,{...fields,...current,bytes:1},{...acl,...current}).exit,-1);
 assert.deepEqual(successor.inspect(),locked);
 console.log("retention file sizes in bytes",start,settled,sample());
});
