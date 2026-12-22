// Exercise Galerina's owner entry with synthetic data. No worker is started.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createOwner,createAccessPort,verifyJournal} from "../../host/owner.mjs";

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

function setup(t){
 const dir=mkdtempSync(join(tmpdir(),"owner-signals-"));
 const file=join(dir,"journal");
 const port=createAccessPort(join(dir,"ledger"),{page:4096,cap:8192,applicable:8192,
  outside:0,slots:2,measured:1,expires:Date.now()+55000},0);
 const owner=createOwner(file,1,4,2,port);
 t.after(()=>{assert.equal(owner.close(),1);return assert.equal(port.close(),1);});
 const request=delta=>{
  const h=owner.handle();
  return port.decide(owner,{...base,...h,bytes:1,...delta},{...grant,...h});
 };
 return {file,port,owner,request};
}

// Explicitly distinguish missing evidence from an independent denial.
function held(result,memory){
 assert.deepEqual([result.memory,result.exit,result.reason,result.permission,result.entitlement],
  [memory,-1,"WITHHELD",1,1]);
 assert.equal(Object.hasOwn(result,"ticket"),false);
 return;
}

test("wire UNKNOWN cannot mask an independent memory denial or reserve any bytes",t=>{
 const {owner,port,request,file}=setup(t);
 const start=port.inspect(),handle=owner.handle();
 const failures=[
  {cleanupDone:0},{releaseTick:1},{tracked:0},{stuckBytes:1},{retainedHandles:3},
  {leases:1},{deadline:1},{cancel:1,worker:1},{resetRef:1},{eraseProven:0},
  {aliasExpired:1},{consumedCount:2},{quarantineBytes:2},{index:4}
 ];
 let controls=0;
 for(const name of ["cli","reply","restart"]){
  held(request({[name]:-128}),0);
  for(const failure of failures){
   held(request({...failure,[name]:-128}),-1);
   controls++;
   continue;
  }
  assert.deepEqual(owner.handle(),handle);
  assert.deepEqual(port.inspect(),start);
  continue;
 }
 assert.equal(controls,42);
 assert.equal(owner.anchor().count,0);
 assert.equal(verifyJournal(file,owner.anchor()),true);
 return;
});

test("only the complete signal triple can obtain a reservation",t=>{
 const {owner,port,request}=setup(t);
 const states=[-128,-1,0,1];
 const initial=owner.handle(),before=port.inspect();
 let denied=0,unknown=0,positive=0;
 for(const cli of states)for(const reply of states)for(const restart of states){
  const tuple=[cli,reply,restart];
  const result=request({cli,reply,restart});
  if(tuple.every(x=>x===1)){
   assert.deepEqual([result.memory,result.exit,result.reason],[1,1,"RESERVED"]);
   assert.equal(port.inspect().used,4096);
   assert.equal(port.cancel(result.ticket).exit,1);
   assert.equal(port.cancel(result.ticket).exit,-1);
   positive++;
   continue;
  }
  const refusal=tuple.includes(-1);
  held(result,refusal?-1:0);
  denied+=Number(refusal);
  unknown+=Number(!refusal);
  assert.deepEqual(port.inspect(),before);
  assert.deepEqual(owner.handle(),initial);
  continue;
 }
 assert.deepEqual([denied,unknown,positive],[37,26,1]);
 assert.deepEqual(port.inspect(),{...before,issued:1});
 assert.equal(owner.handle().generation,initial.generation+1);
 return;
});

test("missing freshness never grants a ticket or upgrades unknown observations",t=>{
 const {owner,port,request}=setup(t);
 const before=port.inspect(),handle=owner.handle();
 for(const evidence of [-128,-1,0,2,2147483647]){
  for(const key of ["cli","reply","restart"]){
   held(request({[key]:-128,evidence}),0);
   continue;
  }
  continue;
 }
 assert.deepEqual(port.inspect(),before);
 assert.deepEqual(owner.handle(),handle);
 return;
});
