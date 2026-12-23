// No payload or worker. The only effects are private diagnostic ledgers,
// cancellations and recovery of deliberately outstanding reservations.
import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtempSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import * as real from "../../host/owner.mjs";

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
const profile=()=>({page:4096,cap:8192,applicable:8192,outside:0,slots:2,measured:1,expires:Date.now()+60000});
const max=2147483647;

function open(t,api=real){
 const dir=mkdtempSync(join(tmpdir(),"owner-extent-"));
 const file=join(dir,"ledger");
 const port=api.createAccessPort(file,profile(),0);
 const owner=api.createOwner(join(dir,"journal"),1,4,2,port);
 t.after(()=>{owner.close();return port.close()});
 function request(delta,auth={}){
  const h=owner.handle();
  return port.decide(owner,{...base,...h,bytes:1,...delta},{...grant,...h,...auth});
 }
 return {port,owner,request,file};
}

function refused(c,delta,memory,auth={}){
 const state=c.port.inspect(),handle=c.owner.handle(),anchor=c.owner.anchor();
 assert.equal(state.exit,1);
 const got=c.request(delta,auth);
 assert.equal(got.exit,-1,JSON.stringify(delta));
 assert.equal(got.memory,memory,JSON.stringify(delta));
 assert.equal(Object.hasOwn(got,"ticket"),false);
 assert.equal(Object.hasOwn(got,"charge"),false);
 assert.deepEqual(c.port.inspect(),state);
 assert.deepEqual(c.owner.handle(),handle);
 assert.deepEqual(c.owner.anchor(),anchor);
 return;
}

test("M05 refuses padding and raised limits beyond the exact reservation",t=>{
 const c=open(t);
 let rejected=0;
 for(const bytes of [1,2,4095,4096,4097,8191,8192]){
  for(const amount of [bytes+1,Math.ceil(bytes/4096)*4096+1,max]){
   refused(c,{bytes,amount,maxCopy:max},-1);
   rejected++;
   continue;
  }
  if(bytes>1){
   refused(c,{bytes,amount:bytes,maxCopy:bytes-1},-1);
   rejected++;
  }
  const ticket=c.request({bytes,amount:bytes,maxCopy:max});
  assert.equal(ticket.exit,1);
  assert.equal(ticket.charge,Math.ceil(bytes/4096)*4096);
  assert.equal(c.port.cancel(ticket.ticket).exit,1);
  assert.equal(c.port.cancel(ticket.ticket).exit,-1);
  assert.equal(c.port.inspect().used,0);
  continue;
 }
 assert.equal(c.port.inspect().issued,7);
 assert.equal(c.owner.handle().generation,9);
 assert.equal(rejected,27);
 return;
});

test("M05 keeps unknowns separate, requiring verified tracking, identity and evidence",t=>{
 const c=open(t);
 refused(c,{tracked:0},-1);
 for(const delta of [{amount:0},{amount:-1},{maxCopy:0},{tracked:2},{evidence:0},{evidence:2},
   {amount:2147483648},{bytes:0},{amount:-0},{amount:1.5},{bytes:1,amount:2,maxCopy:2,evidence:0}]){
  refused(c,delta,0);
  continue;
 }
 refused(c,{bytes:1,amount:2,maxCopy:2},0,{grant:-1});
 refused(c,{bytes:1,amount:2,maxCopy:2},0,{allocation:9});
 refused(c,{bytes:1,amount:2,maxCopy:2},-1);
 return;
});

test("a refused copy cannot spend a page, free another ticket or survive as a charge",t=>{
 const c=open(t);
 refused(c,{bytes:1,amount:4096,maxCopy:4096},-1);
 const first=c.request({bytes:1,amount:1});
 assert.equal(first.exit,1);
 refused(c,{bytes:1,amount:4096,maxCopy:4096},-1);
 refused(c,{bytes:4096,amount:4096,maxCopy:4096},-1);
 const sibling=real.createOwner(c.file+".other",1,5,2,c.port);
 t.after(()=>sibling.close());
 const h=sibling.handle();
 const second=c.port.decide(sibling,{...base,...h,bytes:4096,amount:4096,maxCopy:4096},{...grant,...h});
 assert.equal(second.exit,1);
 assert.equal(c.port.inspect().used,8192);
 assert.equal(c.port.cancel(first.ticket).exit,1);
 assert.equal(c.port.inspect().used,4096);
 assert.equal(c.owner.close(),1);
 assert.equal(c.port.close(),1);
 const next=real.createAccessPort(c.file,profile(),1);
 t.after(()=>next.close());
 const state=next.inspect();
 assert.deepEqual([state.exit,state.used,state.active,state.quarantined],[1,4096,1,1]);
 assert.equal(next.cancel(second.ticket).exit,-1);
 assert.deepEqual(next.inspect(),state);
 return;
});

// Change only the wiring in a private copy. A parsing or loading failure is
// never counted as detection. Each changed controller must issue the wrong
// ticket, which the test cancels without exposing memory to a worker.
test("M05 detects discarded policy results, page padding and substituted evidence",async t=>{
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("\r\n","\n");
 const combined="ownerPolicy.gate.k3LifeAnd(admission,extent)";
 const extent="ownerPolicy.gate.k3LifeM05Custody(o.tracked,o.amount,o.bytes,o.evidence)";
 const over={bytes:1,amount:2,maxCopy:2};
 const changes=[
  [combined,"admission",over],
  [combined,"extent",{bytes:2,amount:2,maxCopy:1}],
  [extent,"ownerPolicy.gate.k3LifeM05Custody(o.tracked,o.amount,figures.chunk,o.evidence)",over],
  [extent,"ownerPolicy.gate.k3LifeM05Custody(o.tracked,o.amount,o.maxCopy,o.evidence)",over],
  [extent,"ownerPolicy.gate.k3LifeM05Custody(o.tracked,o.bytes,o.bytes,o.evidence)",over],
  [combined,"ownerPolicy.gate.k3MemOr(admission,extent)",over]
 ];
 const original=open(t);
 for(const [from,to,req] of changes){
  refused(original,req,-1);
  assert.equal(source.split(from).length,2);
  const variant=source.replace(from,to).replaceAll("import.meta.url",JSON.stringify(url.href));
  const api=await import("data:text/javascript;base64,"+Buffer.from(variant).toString("base64"));
  const c=open(t,api);
  const result=c.request(req);
  assert.deepEqual([result.exit,result.memory,c.port.inspect().used],[1,1,4096]);
  assert.equal(c.port.cancel(result.ticket).exit,1);
  continue;
 }
 t.diagnostic(JSON.stringify({detected:changes.length,mutations:changes.length}));
 return;
});

test("a cancelled reservation cannot pass the local dispatch handoff",t=>{
 const c=open(t);
 const prior=c.owner.handle();
 const first=c.request({bytes:1,amount:1});
 assert.equal(first.exit,1);
 const current=c.owner.handle();
 assert.equal(c.request({bytes:1,amount:1}).exit,-1);
 assert.equal(c.port.cancel(first.ticket).exit,1);
 const second=c.request({bytes:1,amount:1});
 assert.equal(second.exit,1);
 const stale=c.port.run(first.ticket,"unused",{...grant,...prior});
 assert.equal(stale.exit,-1);
 assert.notEqual(stale.reason,"PLATFORM");
 const fresh=c.port.run(second.ticket,"unused",{...grant,...current});
 assert.equal(fresh.reason,"PLATFORM");
 assert.equal(c.port.inspect().used,4096);
 assert.equal(c.port.cancel(second.ticket).exit,1);
 return assert.equal(c.port.inspect().used,0);
});