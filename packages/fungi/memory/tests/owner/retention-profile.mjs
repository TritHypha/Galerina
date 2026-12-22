// Standalone M08 observation. Run in a disposable Node process with --expose-gc.
// All tickets are synthetic. No worker, secrets or operation are involved.
// Collection is an observation, never authority to refund a page or erase a row.
import assert from "node:assert/strict";
import {mkdtempSync,readdirSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setImmediate as nextTurn} from "node:timers/promises";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

function requireObservation(observed) {
 if(observed===true)return 1;
 console.error("M08 evidence UNKNOWN, exit -1");
 return process.exit(-1);
}
requireObservation(typeof globalThis.gc==="function");
const folder=mkdtempSync(join(tmpdir(),"owner-retention-"));
const db=join(folder,"controller.db"),page=4096;
const profile=()=>({page,cap:page,applicable:page,outside:0,slots:1,measured:1,expires:Date.now()+55000});
const held=[],weak=[];
const batchSize=128, batches=8, total=batchSize*batches;

async function sample(stage,port){
 // Use fresh event-loop turns so deref() cannot keep a target alive across samples.
 await nextTurn();
 globalThis.gc();
 await nextTurn();
 globalThis.gc();
 const {rss,heapUsed,external,arrayBuffers}=process.memoryUsage();
 const {epoch,issued,used,active,quarantined,exit}=port.inspect();
 assert.equal(exit,1);
 const disk=readdirSync(folder).reduce((size,f)=>size+statSync(join(folder,f)).size,0);
 const live=weak.filter(item=>item.deref()).length;
 const row={stage,epoch,issued,used,active,quarantined,held:held.length,live,heapUsed,rss,external,arrayBuffers,disk};
 console.log(JSON.stringify(row));
 requireObservation([heapUsed,rss,external,arrayBuffers,disk].every(n=>Number.isSafeInteger(n)&&n>=0));
 requireObservation(live===held.length);
 return 1;
}

function reserve(port,owner,epoch,generation){
 const h=owner.handle();
 assert.deepEqual(h,{owner:epoch,allocation:4,generation});
 const result=port.decide(owner,{...fields,...h,bytes:1},{...acl,...h});
 assert.equal(result.exit,1);
 assert.equal(result.charge,page);
 return result.ticket;
}
function settle(port,owner,epoch){
 for(let i=1;i<=batchSize;i++){
  const ticket=reserve(port,owner,epoch,i);
  assert.equal(port.cancel(ticket).exit,1);
  assert.equal(port.cancel(ticket).exit,-1);
  held.push(ticket);
  weak.push(new WeakRef(ticket));
 }
 return 1;
}

for(let epoch=1;epoch<=batches;epoch++){
 const port=createAccessPort(db,profile(),epoch-1);
 const owner=createOwner(join(folder,"journal-"+epoch),epoch,4,1,port);
 await sample("start",port);
 assert.equal(settle(port,owner,epoch),1);
 const settled={epoch,used:0,active:0,issued:epoch*batchSize,quarantined:0,exit:1};
 assert.deepEqual(port.inspect(),settled);
 assert.equal(held.length,batchSize);
 assert.equal(weak.length,batchSize);
 await sample("held",port);
 held.length=0;
 await sample("released",port);
 assert.deepEqual(port.inspect(),settled);
 weak.length=0;
 assert.equal(owner.close(),1);
 assert.equal(port.close(),1);
}

// Let the last ticket become unreachable without cancelling it. A restart
// must still charge it and refuse each subsequent one-page request.
function abandon(){
 const port=createAccessPort(db,profile(),batches);
 const owner=createOwner(join(folder,"pending"),batches+1,4,1,port);
 const ticket=reserve(port,owner,batches+1,1);
 weak.push(new WeakRef(ticket));
 assert.deepEqual(port.inspect(),{epoch:batches+1,used:page,active:1,issued:total+1,quarantined:0,exit:1});
 assert.equal(owner.close(),1);
 assert.equal(port.close(),1);
 return 1;
}
assert.equal(abandon(),1);
for(let epoch=batches+2;epoch<=batches+5;epoch++){
 const port=createAccessPort(db,profile(),epoch-1);
 const owner=createOwner(join(folder,"locked-"+epoch),epoch,4,1,port);
 const locked={epoch,used:page,active:1,issued:total+1,quarantined:1,exit:1};
 assert.deepEqual(port.inspect(),locked);
 assert.equal(weak.length,1);
 await sample("quarantined",port);
 const h=owner.handle();
 const denied=port.decide(owner,{...fields,...h,bytes:1},{...acl,...h});
 assert.equal(denied.exit,-1);
 assert.equal(Object.hasOwn(denied,"ticket"),false);
 assert.deepEqual(port.inspect(),locked);
 assert.equal(owner.close(),1);
 assert.equal(port.close(),1);
}
console.log("M08 observations complete",total);
