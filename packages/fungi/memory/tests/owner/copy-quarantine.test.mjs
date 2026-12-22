// Synthetic diagnostic reservations only. A separate byte fixture demonstrates
// why an unrelated source wipe cannot close a copy's outstanding obligation.
import {test} from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {mkdtempSync,appendFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {DatabaseSync} from "node:sqlite";
import * as api from "../../host/owner.mjs";

const base=Object.freeze({
 classToken:1,consumed:0,childMem:16,parentMem:16,fuel:12,parentFuel:12,
 steps:2,parentSteps:2,cancel:0,worker:0,cleanupDone:1,wipeTick:1,
 releaseTick:2,tracked:1,amount:1,maxCopy:2,stuckBytes:0,retainedBytes:1,
 retainedHandles:1,maxBytes:2,maxHandles:2,leases:0,nowTick:1,deadline:2,
 restart:1,resetRef:0,eraseProven:1,aliasExpired:0,consumedCount:1,consumedLimit:1,
 quarantineBytes:1,quarantineLimit:1,pureToken:1,clockClass:-1,declared:1,hi:0,
 lo:1,sign:1,index:2,length:2,limit:4,cli:1,
 op:0,reply:1,evidence:1
});
const grant=Object.freeze({op:0,grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1});

function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),"copy-charge-"));
 const file=join(folder,"ledger");
 function open(previous){
  const profile={page:4096,cap:16384,applicable:16384,outside:0,slots:4,measured:1,expires:Date.now()+55000};
  const port=api.createAccessPort(file,profile,previous);
  const owners=new Map();
  function reserve(id,bytes){
   const journal=join(folder,"journal-"+previous+"-"+id);
   if(!owners.has(id))owners.set(id,api.createOwner(journal,previous+1,id,1,port));
   const owner=owners.get(id);
   const h=owner.handle(),facts={...grant,...h};
   const row=port.decide(owner,{...base,...h,bytes,amount:bytes,maxCopy:bytes},facts);
   return {row,facts,journal,owner};
  }
  t.after(()=>{
   for(const item of owners.values()){item.close();continue;}
   return port.close();
  });
  return {port,reserve};
 }
 return {open,file,...open(0)};
}

function withheld(port,item,residue,expected){
 const {ticket}=item.row;
 assert.equal(item.row.exit,1);
 const read=api.beginReservationReview(port,ticket);
 assert.equal(read.exit,1);
 const got=api.reportUnresolvedCopy(port,ticket,residue);
 assert.deepEqual(got,{exit:-1,reason:"CUSTODY",memory:expected,cleanup:"QUARANTINED"});
 assert.equal(Object.isFrozen(got),true);
 assert.equal(api.finishReservationReview(port,ticket,read).exit,-1);
 assert.equal(port.cancel(ticket).exit,-1);
 assert.equal(port.run(ticket,"unverified",item.facts).exit,-1);
 assert.equal(api.beginReservationReview(port,ticket).exit,-1);
 assert.equal(api.reportUnresolvedCopy(port,ticket,1).reason,"UNVERIFIED");
 return;
}

test("M05 a separate copy retains its exact page charge through cancellation and restart",t=>{
 const {port,reserve,open,file}=fixture(t);
 const source=reserve(1,1),copy=reserve(2,4097);
 assert.equal(source.row.exit,1);
 assert.equal(copy.row.exit,1);
 assert.equal(port.inspect().used,12288);
 // Only the synthetic fixture owns bytes. The real tickets never dispatch.
 const original=Uint8Array.of(7);
 const alias=original.subarray(0,1);
 const independent=new Uint8Array(4097);
 independent.set(original);
 original.fill(0);
 assert.equal(alias[0],0);
 assert.equal(independent[0],7);
 withheld(port,copy,independent[0]===7?1:0,-1);
 independent.fill(0);
 assert.equal(port.cancel(source.row.ticket).exit,1);
 assert.deepEqual(port.inspect(),{epoch:1,used:8192,active:1,issued:2,quarantined:1,exit:1});
 assert.equal(reserve(2,1).row.exit,-1);
 const control=reserve(3,1);
 assert.equal(port.cancel(control.row.ticket).exit,1);
 assert.equal(port.close(),1);
 const next=open(1);
 assert.deepEqual(next.port.inspect(),{epoch:2,used:8192,active:1,issued:3,quarantined:1,exit:1});
 assert.equal(next.reserve(2,1).row.exit,-1);
 assert.equal(next.port.cancel(copy.row.ticket).exit,-1);
 const db=new DatabaseSync(file,{readOnly:true});
 const rows=db.prepare("SELECT epoch,allocation,generation,bytes,cost,state FROM charges WHERE state<>5").all();
 db.close();
 assert.deepEqual(rows.map(row=>Object.values(row)),[[1,2,1,4097,8192,4]]);
 return;
});

test("M05 missing, malformed or zero residue cannot prove erasure or run input hooks",t=>{
 let touched=0;
 const hostile=new Proxy({},{get(){touched++;return 1;}});
 for(const residue of [0,-0,-1,1.25,2147483648,1n,"0",true,hostile,undefined]){
  const {port,reserve}=fixture(t);
  withheld(port,reserve(1,1),residue,0);
  assert.equal(port.inspect().quarantined,1);
  assert.equal(port.inspect().used,4096);
  continue;
 }
 assert.equal(touched,0);
 return;
});

test("M05 a copied ticket or foreign controller cannot quarantine a different obligation",t=>{
 const a=fixture(t),b=fixture(t);
 const item=a.reserve(1,1),other=b.reserve(1,1);
 const left=a.port.inspect(),right=b.port.inspect();
 for(const [port,ticket] of [[a.port,other.row.ticket],[b.port,item.row.ticket],[a.port,{...item.row.ticket}],[{},item.row.ticket]]){
  assert.equal(api.reportUnresolvedCopy(port,ticket,1).exit,-1);
  continue;
 }
 assert.deepEqual(a.port.inspect(),left);
 assert.deepEqual(b.port.inspect(),right);
 assert.equal(a.port.cancel(item.row.ticket).exit,1);
 assert.equal(api.reportUnresolvedCopy(a.port,item.row.ticket,1).exit,-1);
 assert.equal(a.port.inspect().quarantined,0);
 withheld(b.port,other,2147483647,-1);
 return;
});

test("M05 a journal failure cannot hide a known residue or resurrect a ticket",t=>{
 const {port,reserve}=fixture(t);
 const item=reserve(1,1);
 appendFileSync(item.journal,"extra");
 assert.equal(api.beginReservationReview(port,item.row.ticket).exit,-1);
 const result=api.reportUnresolvedCopy(port,item.row.ticket,1);
 assert.deepEqual([result.exit,result.memory,result.cleanup],[-1,-1,"QUARANTINED"]);
 assert.equal(port.cancel(item.row.ticket).exit,-1);
 assert.equal(port.inspect().quarantined,1);
 return;
});

test("M05 a failed storage write cannot claim durable quarantine or enable a refund",t=>{
 const {port,reserve,file}=fixture(t);
 const item=reserve(1,1);
 const db=new DatabaseSync(file);
 db.exec("UPDATE charges SET bytes=2 WHERE allocation=1");
 db.close();
 const result=api.reportUnresolvedCopy(port,item.row.ticket,1);
 assert.deepEqual([result.exit,result.memory,result.cleanup],[-1,-1,"HELD"]);
 assert.equal(port.cancel(item.row.ticket).exit,-1);
 assert.equal(port.inspect().exit,-1);
 return;
});
