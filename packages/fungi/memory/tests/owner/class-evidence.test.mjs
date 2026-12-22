// Exercise Galerina's owner entry with synthetic data. No worker is started.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync} from "node:fs";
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
 const dir=mkdtempSync(join(tmpdir(),"owner-classes-"));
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

test("M02 an unknown class withholds with UNKNOWN while preserving definite identity failures",t=>{
 const {file,port,owner,request}=setup(t);
 const start=owner.handle(),before=port.inspect();
 let count=0;
 for(const classToken of [0,-128,-1,6,2147483647,-2147483648]){
  for(const delta of [{},{generation:1},{owner:2},{allocation:9},{consumed:1},{consumed:-1}]){
   const result=request({classToken,...delta});
   const evidence=Object.keys(delta).length===0?0:-1;
   assert.deepEqual([result.exit,result.memory,result.entitlement,result.permission,result.reason],
    [-1,evidence,0,0,"IDENTITY"]);
   assert.equal(Object.hasOwn(result,"ticket"),false);
   assert.equal(owner.anchor().count,++count);
   assert.deepEqual(owner.handle(),start);
   assert.deepEqual(port.inspect(),before);
   continue;
  }
  continue;
 }
 assert.equal(verifyJournal(file,owner.anchor()),true);
 const records=readFileSync(file,"utf8").trimEnd().split("\n").map(row=>JSON.parse(row));
 assert.equal(records.length,count);
 assert.ok(records.every((r,i)=>r.sequence===i+1&&r.verdict===-1));
 const valid=request({});
 assert.equal(valid.exit,1);
 return assert.equal(port.cancel(valid.ticket).exit,1);
});

// The applicable class itself is the M02 probe. Each other row changes
// only the named obligation. An identity failure stops before later checks.
const inputKeys="cleanupDone classToken generation wipeTick releaseTick tracked amount maxCopy stuckBytes retainedHandles maxHandles leases nowTick deadline worker cancel restart resetRef eraseProven aliasExpired owner allocation consumedCount consumedLimit quarantineBytes quarantineLimit evidence consumed".split(" ");
const probes=[
 ["M01",{cleanupDone:0}],["M02",{}],["M03",{generation:2147483646}],
 ["M04",{releaseTick:1}],["M05",{tracked:0}],["M06",{generation:1}],
 ["M07",{stuckBytes:1}],["M08",{retainedHandles:3}],["M09",{leases:1}],
 ["M10",{nowTick:2}],["M11",{worker:1,cancel:1}],["M12",{restart:-1}],
 ["M13",{resetRef:1}],["M14",{eraseProven:0}],["M15",{aliasExpired:1}],
 ["M16",{owner:2}],["M17",{allocation:3}],["M18",{consumedCount:2}],
 ["M19",{quarantineBytes:2}],["M20",{evidence:0}]
];

test("owner-class/v1 covers M01 to M20 for all five classes and an unrecognised token",t=>{
 const records=[];
 for(const classToken of [1,2,3,4,5,6]){
  const {owner,port,request,file}=setup(t);
  let issued=0,refusals=0;
  for(const [name,delta] of probes){
   const current=owner.handle();
   const stale=["M03","M06","M16","M17"].includes(name);
   const early=classToken!==1||stale;
   const positive=classToken===1&&name==="M02";
   const unknown=classToken===6&&!stale||classToken===1&&name==="M20";
   const expected=positive?1:unknown?0:-1;
   const reason=early?"IDENTITY":positive?"RESERVED":"WITHHELD";
   const presented={...base,...current,classToken,...delta};
   const inputs=inputKeys.map(k=>presented[k]);
   const got=request({classToken,...delta});
   const effect=Number(positive);
   issued+=effect;
   refusals+=Number(early);
   const label=name+"/"+classToken;
   assert.deepEqual([got.memory,got.exit,got.reason,got.permission,got.entitlement],
    [expected,positive?1:-1,reason,Number(!early),Number(!early)],label);
   assert.equal(Object.hasOwn(got,"ticket"),positive,label);
   assert.equal(owner.anchor().count,refusals,label);
   assert.equal(owner.handle().generation,current.generation+effect,label);
   const before=port.inspect();
   assert.deepEqual(before,{epoch:1,issued,active:effect,used:4096*effect,quarantined:0,exit:1},label);
   if(positive){
    assert.equal(port.cancel(got.ticket).exit,1);
    assert.equal(port.cancel(got.ticket).exit,-1);
   }
   const after=port.inspect();
   assert.deepEqual(after,{...before,used:0,active:0},label);
   records.push([name,inputs,got.memory,got.exit,got.reason,before.used,after.used,
    after.issued,owner.handle().generation,owner.anchor().count]);
   continue;
  }
  assert.equal(verifyJournal(file,owner.anchor()),true);
  continue;
 }
 assert.equal(records.length,120);
 assert.equal(records.filter(r=>r[3]===1).length,1);
 assert.equal(records.filter(r=>r[2]===0).length,17);
 for(const row of records)t.diagnostic("owner-class/v1 "+JSON.stringify(row));
 return t.diagnostic(JSON.stringify({cells:records.length,yes:1,unknown:17,denied:102,badAllows:0,traps:0}));
});

import {compile,sha} from "../../../core/tensor-plugin/wasm/build.mjs";
import {classSource,buildClass} from "../../wasm/class.mjs";

test("M02 cross-check the compiled precheck and kill altered class decisions",async t=>{
 const file=new URL("../../wasm/owner_class.wasm",import.meta.url);
 const bytes=readFileSync(file);
 assert.deepEqual(await buildClass(),bytes);
 const gate=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const values=[-2147483648,-128,-1,0,1,2,2147483647];
 let cells=0,yes=0;
 for(const identity of values)for(const ownership of values)for(const consumed of values)for(const reuse of values){
  const denied=consumed!==0||identity===-1||ownership===-1||ownership===1&&reuse===-1;
  const live=identity===1&&ownership===1&&consumed===0&&reuse===1;
  const evidence=gate.ownerClassEvidence(identity,ownership,consumed,reuse);
  assert.equal(evidence,live?1:denied?-1:0);
  assert.equal(gate.ownerClassExit(evidence),live?1:-1);
  yes+=Number(live);
  cells++;
  continue;
 }
 for(const x of values)assert.equal(gate.ownerClassExit(x),x===1?1:-1);
 assert.deepEqual([cells,yes],[2401,1]);
 const original=classSource();
 const variants=[
  ["consumed","consumed != 0","consumed == 0",[1,1,1,1],-1,1],
  ["identity","identity == -1","identity == -128",[-1,0,0,-1],-1,0],
  ["class refusal","ownership == -1","ownership == -128",[1,-1,0,-1],-1,0],
  ["ambiguity","ownership != 1","ownership == -1",[1,0,0,-1],0,-1],
  ["reuse","reuse == -1","reuse == 0",[1,1,0,-1],-1,0],
  ["identity evidence","identity != 1","identity == -1",[0,1,0,1],0,1],
  ["reuse evidence","reuse != 1","reuse == -1",[1,1,0,0],0,1],
  ["terminal","_ => return -1","_ => return 1",[0],-1,1]
 ];
 for(const [name,from,to,args,prior,wrong] of variants){
  assert.equal(original.split(from).length,2);
  const {wasm}=await compile(original.replace(from,to),"owner-class.fungi");
  const altered=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
  const operation=args.length===1?"ownerClassExit":"ownerClassEvidence";
  assert.equal(gate[operation](...args),prior,name);
  assert.equal(altered[operation](...args),wrong,name);
  continue;
 }
 assert.deepEqual(readFileSync(file),bytes);
 return t.diagnostic(JSON.stringify({cells,yes,badAllows:0,traps:0,caught:variants.length,total:8,sha256:sha(bytes)}));
});
