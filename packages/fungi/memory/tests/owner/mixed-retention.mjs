// Standalone synthetic M08/M18/M19 measurement. No worker or payload.
// Use a disposable process with --expose-gc. Never use samples as authority.
import assert from "node:assert/strict";
import {mkdtempSync,readdirSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {setImmediate as nextTurn,setTimeout as delay} from "node:timers/promises";
import {createAccessPort,createOwner,reportUnresolvedCopy} from "../../host/owner.mjs";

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
const paced=process.argv.length===4&&process.argv[2]==="--pace-ms"&&/^[1-9][0-9]{0,4}$/.test(process.argv[3]);
const paceMs=paced?Number(process.argv[3]):0;
requireObservation(process.argv.length===2||(process.argv.length===3&&process.argv[2]==="--retain")
 ||(paced&&paceMs<=10000));
const retain=process.argv.length===3;
const folder=mkdtempSync(join(tmpdir(),"mixed-retention-"));
const db=join(folder,"controller.db");
const page=4096, rounds=32, slots=rounds+1, cap=57*page;
const sizes=[1,4096,4097,8193], costs=[page,page,page*2,page*3];
const held=[],weak=[],control=[];
let charged=0,issued=0,quarantined=0;

function open(epoch){
 const profile={page,cap,applicable:cap,outside:0,slots,measured:1,expires:Date.now()+55000};
 return createAccessPort(db,profile,epoch-1);
}

function request(port,owner,bytes){
 const h=owner.handle();
 return port.decide(owner,{...fields,...h,bytes,consumedCount:issued,consumedLimit:4096,
  quarantineBytes:charged,quarantineLimit:cap},{...acl,...h});
}

function issue(port,owner,bytes,cost){
 const result=request(port,owner,bytes);
 assert.equal(result.exit,1);
 assert.equal(result.charge,cost);
 const ticket=result.ticket;
 issued++;
 held.push(ticket);
 weak.push(new WeakRef(ticket));
 return ticket;
}

function refuse(port,owner,bytes){
 const before=port.inspect(),h=owner.handle();
 const result=request(port,owner,bytes);
 assert.equal(result.exit,-1);
 assert.equal(result.memory,-1);
 assert.equal(result.reason,"WITHHELD");
 assert.equal(Object.hasOwn(result,"ticket"),false);
 assert.deepEqual(owner.handle(),h);
 assert.deepEqual(port.inspect(),before);
 return 1;
}

// Independent row inspection includes the actual allocation identity, exact
// size and charge. A matching aggregate cannot hide a substituted allocation.
function inspectRows(epoch){
 const reader=new DatabaseSync(db,{readOnly:true,allowExtension:false});
 const rows=reader.prepare("SELECT epoch,allocation,generation,bytes,cost,state FROM charges ORDER BY epoch,allocation,generation LIMIT 4097").all();
 reader.close();
 assert.equal(rows.length,issued);
 let bytes=0;
 for(const [i,r] of rows.entries()){
  const e=Math.floor(i/128)+1,k=(e-1)%4,g=i%128+1;
  if(g===128){
   const state=e===epoch&&e%2===1?1:4;
   assert.deepEqual({...r},{epoch:e,allocation:100+e,generation:1,bytes:sizes[k],cost:costs[k],state});
   if(state===4){bytes+=r.cost;continue}
   continue;
  }
  assert.deepEqual({...r},{epoch:e,allocation:4,generation:g,bytes:1,cost:page,state:5});
  continue;
 }
 return bytes;
}

async function sample(stage,port,epoch,pending){
 await nextTurn();
 globalThis.gc();
 await nextTurn();
 globalThis.gc();
 const live=weak.filter(ref=>ref.deref()).length;
 const {rss,heapUsed,external,arrayBuffers}=process.memoryUsage();
 const disk=readdirSync(folder).reduce((sum,f)=>sum+statSync(join(folder,f)).size,0);
 const peakKiB=process.resourceUsage().maxRSS;
 const used=charged+pending;
 const active=quarantined+Number(pending>0);
 assert.deepEqual(port.inspect(),{epoch,used,issued,active,quarantined,exit:1});
 assert.equal(inspectRows(epoch),charged);
 console.log(JSON.stringify({stage,epoch,issued,used,active,quarantined,charged,pending,
  held:held.length,live,heapUsed,rss,external,arrayBuffers,peakKiB,disk}));
 requireObservation([heapUsed,rss,external,arrayBuffers,peakKiB,disk].every(n=>Number.isSafeInteger(n)&&n>=0));
 requireObservation(live===held.length);
 return 1;
}

function spend(port,owner,epoch,g){
 const ticket=issue(port,owner,1,page);
 if(epoch===rounds&&g===127){
  const peak=port.inspect();
  assert.deepEqual(peak,{epoch,issued:4096,used:cap,active:slots,quarantined:32,exit:1});
  console.log(JSON.stringify({stage:"peak",...peak}));
 }else{assert.ok(issued<4096)}
 assert.equal(port.cancel(ticket).exit,1);
 assert.equal(port.cancel(ticket).exit,-1);
 return 1;
}

function leaveCharge(port,epoch){
 const owner=createOwner(join(folder,"residue-"+epoch),epoch,100+epoch,1,port);
 const k=(epoch-1)%4;
 const ticket=issue(port,owner,sizes[k],costs[k]);
 if(epoch%2===1){
  assert.equal(owner.close(),1);
  return costs[k];
 }
 const residue=epoch%4===0?1:0;
 const result=reportUnresolvedCopy(port,ticket,residue);
 assert.deepEqual(result,{exit:-1,reason:"CUSTODY",cleanup:"QUARANTINED",memory:residue>0?-1:0});
 assert.equal(port.cancel(ticket).exit,-1);
 charged+=costs[k];
 quarantined++;
 assert.equal(owner.close(),1);
 return 0;
}

for(let epoch=1;epoch<=rounds;epoch++){
 const port=open(epoch);
 const owner=createOwner(join(folder,"churn-"+epoch),epoch,4,1,port);
 await sample("start",port,epoch,0);
 const pending=leaveCharge(port,epoch);
 if(epoch===rounds){
  assert.equal(charged,cap-page);
  assert.equal(refuse(port,owner,page+1),1);
 }else{
  assert.ok(charged+pending<cap-page);
 }
 for(let g=1;g<=127;g++){
  assert.deepEqual(owner.handle(),{owner:epoch,allocation:4,generation:g});
  assert.equal(spend(port,owner,epoch,g),1);
  continue;
 }
 assert.equal(held.length,128);
 await sample("held",port,epoch,pending);
 if(paceMs>0)await delay(paceMs);
 if(retain){control.push(held[1])}else{assert.equal(control.length,0)}
 held.length=0;
 await sample("dropped",port,epoch,pending);
 weak.length=0;
 assert.equal(owner.close(),1);
 assert.equal(port.close(),1);
 charged+=pending;
 quarantined+=Number(pending>0);
 continue;
}
assert.equal(issued,4096);
assert.equal(quarantined,rounds);
assert.equal(charged,cap-page);
for(let epoch=rounds+1;epoch<=rounds+4;epoch++){
 const port=open(epoch);
 const owner=createOwner(join(folder,"full-"+epoch),epoch,4,1,port);
 assert.equal(refuse(port,owner,1),1);
 await sample("full",port,epoch,0);
 assert.equal(owner.close(),1);
 assert.equal(port.close(),1);
 continue;
}
console.log("Mixed retention observations complete",issued);
