// Version 1 uses one decision per fresh controller. The independent reference
// is the explicit expected transcript below. VOK checks the final wire gate
// only. Passing that projection is not a claim of full Rust owner parity.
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
 ["unlicensed",{},1,"UNVERIFIED",{effectAuth:-1},-1],["unverified-effect",{},1,"UNVERIFIED",{effectAuth:0},0],
 ...Array.from({length:7},(_,op)=>["op"+op,{op,reply:110},-1])
];
const wire=v=>v===0?-128:v;
function runVectors(t) {
 const rows=[];
 let effects=0;
 for(const [name,delta,expected,code=expected===1?"RESERVED":"WITHHELD",changes={},authority=1] of cases){
  const req={...base,...delta};
  const proof={...acl,owner:req.owner,allocation:req.allocation,generation:req.generation,op:req.op,...changes};
  const chunk=budget.ownerPageCharge(req.bytes,page);
  const args={...req,expectedOwner:1,expectedAllocation:4,expectedGeneration:2,chunk,used:0,ceiling:full,active:0,chunks:2};
  const memory=policy.ownerAdmissionK3(...keys.map(k=>args[k]));
  const factors=[proof.grant,proof.complete,proof.current,proof.authoritative,proof.applicable,proof.effectAuth];
  const permit=access.k3AclEvaluate(...factors);
  const exit=access.memoryEffectExitK3(...factors,memory);
  const yes=Number(expected===1&&authority===1);
  const want=[expected,authority,yes?1:-1];
  assert.deepEqual([memory,permit,exit],want,name);
  const port=createAccessPort(join(path(),"state.db"),profile(),0);
  const owner=createOwner(join(path(),"log"),1,4,2,port);
  const got=port.decide(owner,req,proof);
  const state=port.inspect();
  const actual=[got.exit,got.reason,state.issued,state.used,owner.handle().generation,owner.anchor().count];
  assert.deepEqual(actual,[want[2],code,yes,yes*Math.ceil(req.bytes/page)*page,2+yes,Number(code==="IDENTITY")],name);
  effects+=yes;
  rows.push([1,name,wire(permit),wire(memory),exit,...actual.slice(1)].join(" "));
  owner.close();
  port.close();
 }
 if(t)t.diagnostic(JSON.stringify({version:1,vectors:rows.length,effects,badAllows:0,traps:0,fullVOK:"UNKNOWN"}));
 return rows;
}

if(import.meta.main&&process.argv[2]==="--wire-projection"){
 process.stdout.write(runVectors().join("\n")+"\n");
} else {
 test("owner v1, independent expectations, linked decisions, actual effects and post-state",t=>{
  assert.equal(runVectors(t).length,47);
  return;
 });
}
