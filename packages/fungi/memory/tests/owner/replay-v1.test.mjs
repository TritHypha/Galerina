// Version 1 has 47 decisions on fresh controllers. Keep --wire-projection
// stable for the existing VOK gate check. --owner-transcript separates raw
// input from observed state for independent, verification-only replay.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

const page=4096,full=67108864;
const path=()=>mkdtempSync(join(tmpdir(),"page-budget-"));
const profile=changes=>({page,cap:full,applicable:full,outside:0,slots:2,measured:1,expires:Date.now()+30000,...changes});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

const load=name=>new WebAssembly.Instance(new WebAssembly.Module(
 readFileSync(new URL("../../wasm/owner_"+name+".wasm",import.meta.url)))).exports;
const policy=load("policy"),access=load("access"),budget=load("budget");
const base={...fields,bytes:1};
const cases=[
 ["ALLOW",{},1],["M01",{cleanupDone:0},-1],["M02",{classToken:2},-1,"IDENTITY"],
 ["M03",{generation:2147483646},-1,"IDENTITY"],["M04",{releaseTick:1},-1],
 ["M05",{tracked:0},-1],["M06",{generation:1},-1,"IDENTITY"],
 ["M07",{stuckBytes:1},-1],["M08",{retainedHandles:3},-1],
 ["M09",{leases:1},-1],["M10",{nowTick:2},-1],["M11",{worker:1},-1],
 ["M12",{restart:-1},-1],["M13",{resetRef:1},-1],["M14",{eraseProven:0},-1],
 ["M15",{aliasExpired:1},-1],["M16",{owner:2},-1,"IDENTITY"],["M17",{allocation:3},-1,"IDENTITY"],
 ["M18",{consumedCount:2},-1],["M19",{quarantineBytes:2},-1],["M20",{evidence:0},0],
 ["expiry",{nowTick:3},-1],["epoch",{owner:0},-1,"IDENTITY"],["span",{length:4},-1],
 ["narrow",{hi:2},-1],["secret-copy",{amount:3},-1],["clock",{pureToken:1,clockClass:1,declared:-1},-1],
 ["wire",{reply:-128},0],["bare-zero",{reply:0},0],["unknown-cli",{cli:-128},0],
 ["cancel",{cancel:1},-1],["child",{childMem:17},-1],["used-handle",{consumed:1},-1,"IDENTITY"],
 ["too-large",{bytes:full+1},-1],["rounded",{bytes:8193},1],["at-limit",{bytes:full},1],
 ["absence",{},1,"UNVERIFIED",{grant:-1},-1],["incomplete",{},1,"UNVERIFIED",{complete:0},0],
 ["unlicensed",{},1,"UNVERIFIED",{effectAuth:-1},-1,1],["unverified-effect",{},1,"UNVERIFIED",{effectAuth:0},0,1],
 ...Array.from({length:7},(_,op)=>["op"+op,{op,reply:110},-1])
];
const wire=v=>v===0?-128:v;
function snapshot(port){
 const s=port.inspect();
 assert.equal(s.exit,1);
 return [s.epoch,s.issued,s.used,s.active,s.quarantined];
}

// Exercise cancellation, duplicate use and a restart with an unresolved
// reservation. This test never calls a worker or handles a payload.
function finish(file,owner,port,got,restart,yes){
 assert.equal(owner.close(),1);
 if(restart===1){
  assert.equal(yes,1);
  assert.equal(port.close(),1);
  const next=createAccessPort(file,profile(),1);
  const result=[0,next.cancel(got.ticket).exit,...snapshot(next)];
  assert.equal(next.close(),1);
  return result;
 }
 const first=yes?port.cancel(got.ticket):{exit:0};
 if(yes){
  assert.deepEqual(first,{exit:1,reason:"UNISSUED",cleanup:"RELEASED"});
 } else {
  assert.equal(Object.hasOwn(got,"ticket"),false);
 }
 const result=[first.exit,yes?port.cancel(got.ticket).exit:0,...snapshot(port)];
 assert.equal(port.close(),1);
 return result;
}

function runVectors(t) {
 const rows=[],records=[];
 let effects=0;
 for(const [name,delta,expected,code=expected===1?"RESERVED":"WITHHELD",changes={},authority=1,entitled=authority] of cases){
  const req={...base,...delta};
  const proof={...acl,owner:req.owner,allocation:req.allocation,generation:req.generation,op:req.op,...changes};
  const chunk=budget.ownerPageCharge(req.bytes,page);
  const args={...req,expectedOwner:1,expectedAllocation:4,expectedGeneration:2,chunk,used:0,ceiling:full,active:0,chunks:2};
  const memory=policy.ownerAdmissionK3(...keys.map(k=>args[k]));
  const factors=[proof.grant,proof.complete,proof.current,proof.authoritative,proof.applicable,proof.effectAuth];
  // Field 8 is the raw byte request in this transcript. The reference
  // must independently compute the page charge. No verdict is an input.
  const restart=Number(name==="at-limit");
  const inputs=[...keys.map(k=>k==="chunk"?req.bytes:args[k]),...factors,page,restart];
  assert.equal(inputs.length,64);
  const entitlement=access.memoryEntitlementK3(...factors.slice(0,5));
  assert.equal(entitlement,entitled,name);
  const permit=access.k3AclEvaluate(...factors);
  const exit=access.memoryEffectExitK3(...factors,memory);
  const yes=Number(expected===1&&authority===1);
  const want=[expected,authority,yes?1:-1];
  assert.deepEqual([memory,permit,exit],want,name);
  const file=join(path(),"state.db");
  const port=createAccessPort(file,profile(),0);
  const owner=createOwner(join(path(),"log"),1,4,2,port);
  const got=port.decide(owner,req,proof);
  const state=port.inspect();
  const actual=[got.exit,got.reason,state.issued,state.used,owner.handle().generation,owner.anchor().count];
  assert.deepEqual(actual,[want[2],code,yes,yes*Math.ceil(req.bytes/page)*page,2+yes,Number(code==="IDENTITY")],name);
  effects+=yes;
  rows.push([1,name,wire(permit),wire(memory),exit,...actual.slice(1)].join(" "));
  const charge=yes*Math.ceil(req.bytes/page)*page;
  const identity=code==="IDENTITY";
  const early=identity||code==="UNVERIFIED";
  const evidence=[got.memory,got.entitlement,got.permission,got.exit,got.reason];
  assert.deepEqual(evidence,[identity?-1:early?0:expected,identity?0:entitled,identity?0:authority,want[2],code],name);
  assert.equal(Object.hasOwn(got,"charge"),Boolean(yes),name);
  const before=[...snapshot(port),actual[4],actual[5],yes?got.charge:0];
  assert.deepEqual(before,[1,yes,charge,yes,0,2+yes,Number(identity),charge],name);
  const after=finish(file,owner,port,got,restart,yes);
  assert.deepEqual(after,restart?[0,-1,2,1,full,1,1]:[yes,yes?-1:0,1,yes,0,0,0],name);
  records.push({name,inputs,observed:[memory,entitlement,permit,exit,...evidence,...before,...after]});
  continue;
 }
 if(t)t.diagnostic(JSON.stringify({version:1,vectors:rows.length,effects,badAllows:0,traps:0,fullVOK:"UNKNOWN"}));
 assert.equal(rows.length,47);
 assert.equal(effects,3);
 return {rows,records};
}

function main(){
 if(import.meta.main&&process.argv[2]==="--wire-projection"){
  process.stdout.write(runVectors().rows.join("\n")+"\n");
  return;
 }
 if(import.meta.main&&process.argv[2]==="--owner-transcript"){
  process.stdout.write(JSON.stringify({version:2,records:runVectors().records})+"\n");
  return;
 }
 test("owner v1, independent expectations, linked decisions, actual effects and post-state",t=>{
  assert.equal(runVectors(t).rows.length,47);
  return;
 });
 return;
}
main();
