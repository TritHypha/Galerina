// Synthetic long-lived retention observation. No payload or worker is issued.
// Run with node --expose-gc <file> [milliseconds], up to one hour.
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay,setImmediate as nextTurn} from "node:timers/promises";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const values=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const facts=Object.fromEntries(keys.map((k,i)=>[k,values[i]]).filter(([k])=>
 !k.startsWith("expected")&&!["chunk","used","ceiling","active","chunks"].includes(k)));
const grant={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};
const ms=process.argv.length===2?65000:Number(process.argv[2]);
assert.ok(process.argv.length<=3&&Number.isSafeInteger(ms)&&ms>=1000&&ms<=3600000);
assert.equal(typeof globalThis.gc,"function");
const folder=mkdtempSync(join(tmpdir(),"long-retention-"));
const db=join(folder,"ledger");
const profile=()=>({page:4096,cap:8192,applicable:8192,outside:0,slots:2,measured:1,expires:Date.now()+55000});
const port=createAccessPort(db,profile(),0);
const owner=createOwner(join(folder,"journal"),1,4,1,port);
const peer=createOwner(join(folder,"peer"),1,5,1,port);
const held=[],weak=[];
function reserve(who){
 const h=who.handle();
 const result=port.decide(who,{...facts,...h,bytes:1},{...grant,...h});
 assert.equal(result.exit,1,JSON.stringify({result,h,state:port.inspect()}));
 return result.ticket;
}
for(let i=0;i<128;i++){
 const ticket=reserve(owner);
 assert.equal(port.cancel(ticket).exit,1);
 held.push(ticket);
 weak.push(new WeakRef(ticket));
}
function leavePending(){
 const ticket=reserve(peer);
 return new WeakRef(ticket);
}
const pending=leavePending();
const expected=port.inspect();
assert.deepEqual([expected.used,expected.active,expected.issued],[4096,1,129]);
async function sample(stage){
 await nextTurn();
 globalThis.gc();
 await nextTurn();
 globalThis.gc();
 const live=weak.filter(ref=>ref.deref()).length;
 assert.ok(live<=128);
 if(stage==="held")assert.equal(live,128);
 assert.deepEqual(port.inspect(),expected);
 console.log(JSON.stringify({stage,elapsedMs:Date.now()-started,held:held.length,live,
  pendingReachable:Boolean(pending.deref()),ledger:expected,...process.memoryUsage()}));
}
const started=Date.now();
await sample("held");
const end=started+ms;
while(Date.now()<end){
 await delay(Math.min(10000,end-Date.now()));
 await sample("held");
}
if(ms>=60000){
 const h=owner.handle();
 const expired=port.decide(owner,{...facts,...h,bytes:1},{...grant,...h});
 assert.equal(expired.exit,-1);
 assert.equal(Object.hasOwn(expired,"ticket"),false);
 assert.deepEqual(port.inspect(),expected);
 console.log(JSON.stringify({stage:"expired",exit:expired.exit,ledger:expected}));
}
held.length=0;
await sample("dropped");
assert.equal(owner.close(),1);
assert.equal(peer.close(),1);
assert.equal(port.close(),1);
const reopened=createAccessPort(db,profile(),1);
const state=reopened.inspect();
assert.deepEqual([state.exit,state.used,state.active,state.quarantined],[1,4096,1,1]);
assert.equal(reopened.close(),1);
console.log(JSON.stringify({stage:"complete",durationMs:Date.now()-started,reopened:state,
 note:"Logical charges persist. Collection does not prove erasure."}));
