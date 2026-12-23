import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {link} from "../../wasm/link.mjs";
import {createAccessPort,createOwner,verifyJournal} from "../../host/owner.mjs";
import {accessSource,buildAccess} from "../../wasm/access.mjs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const load=path=>new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL(path,import.meta.url)))).exports;
const policy=load("../../wasm/owner_policy.wasm");
const envelope=load("../../../core/memory-envelope/wasm/memory_envelope.wasm");
const life=load("../../../core/memory-lifecycle/wasm/memory_lifecycle.wasm");
const b5=load("../../../core/post-mr30-b5/wasm/post_mr30_b5.wasm");
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const change=changes=>keys.map((k,i)=>changes[k]??good[i]);
const vals=[0,1,-1,2,-2,-128,2147483647,-2147483648];
const path=()=>mkdtempSync(join(tmpdir(),"owner-evidence-"));
const check=(gate,o)=>gate.ownerAdmissionK3(...change(o));
const tri=(a,b)=>Math.abs(a)>1||Math.abs(b)>1?0:Math.min(a,b);
const valid=v=>v===0||v===1;
const deny=x=>x?1:-1;
function rustRanges(){
 const file=fileURLToPath(new URL("../../../../../packages-ts/galerina-core-runtime/native/vok-authority/src/linear_memory_bounds.rs",import.meta.url));
 const dir=path(),src=join(dir,"range.rs"),binary=join(dir,"range.exe");
 writeFileSync(src,`#[path=r"${file}"] mod authority;
fn main(){
 let s:[i32;8]=[0,1,-1,2,-2,-128,2147483647,-2147483648];
 for x in s { for n in s { for limit in s {
 let result=authority::check_linear_range(authority::IndexType::I32,x as u128,n as u128,limit as u128);
 println!("{}",result.verdict);
 }}}
}`);
 const opts={encoding:"utf8",timeout:60000};
 const cc=spawnSync("rustc",["--edition=2024","-A","dead_code",src,"-o",binary],opts);
 assert.equal(cc.status,0,cc.stderr);
 const run=spawnSync(binary,[],opts);
 assert.equal(run.status,0,run.stderr);
 return run.stdout.trim().split(/\s+/).map(Number);
}

test("independent Cartesian grids for bounds, identity, clock, width and evidence",t=>{
 const rust=rustRanges();assert.equal(rust.length,512);
 const at=performance.now();
 let cells=0,allow=0,position=0;
 const verify=(got,want)=>{assert.equal(got,want,"case "+cells);cells++;if(got===1)allow++;};
 for(const x of vals)for(const y of vals){
  for(const api of [envelope.k3MemAnd,life.k3LifeAnd,b5.k5And,policy.k3LifeAnd])verify(api(x,y),tri(x,y));
  const cancel=valid(x)&&valid(y)?deny(!x&&!y):0;
  verify(envelope.k3MemCancel(x,y),cancel);
  verify(life.k3LifeCancel(x,y),cancel);
  verify(check(policy,{cancel:x,worker:y}),cancel);
  verify(check(policy,{nowTick:x,deadline:y}),x<0||y<0?0:deny(x<y));
  verify(check(policy,{generation:x,expectedGeneration:y}),deny(x===y&&x>0&&x<2147483646));
  verify(check(policy,{reply:x,op:y}),y<0||y>6?-1:x===-128||x===0?0:deny(x===1));
  verify(check(policy,{owner:x,expectedOwner:y}),deny(x>0&&x===y));
  verify(check(policy,{allocation:x,expectedAllocation:y}),deny(x>0&&x===y));
  verify(life.k3LifeM18Consumed(x,y,1),x<0||y<0?0:deny(x<=y));
  verify(life.k3LifeM19Quarantine(x,y,1),x<0||y<0?0:deny(x<=y));
  for(const z of vals){
   const bound=deny(x>=0&&y>=0&&z>=0&&x+y<=z);
   const page=z%65536===0?bound:-1;
   verify(rust[position++],page);verify(policy.ownerPageBoundsK3(x,y,z),page);
   verify(b5.k5Bounds(x,y,z,1),bound);
   verify(check(policy,{index:x,length:y,limit:z}),bound);
   const narrow=Math.abs(z)!==1?0:deny(z===1?x===0&&y>=0:x===-1&&y<0);
   verify(b5.k5NarrowSigned(x,y,z,1),narrow);
   verify(check(policy,{hi:x,lo:y,sign:z}),narrow);
   verify(b5.k5U64(x,y,z,64,1,1),Math.abs(z)===1?z:0);
   const chunk=x<=0||y<0||z<1?0:deny(x+y<=z);
   verify(envelope.k3MemChunk(x,y,z,0,1,1),chunk);
   verify(check(policy,{chunk:x,used:y,ceiling:z}),chunk);
   const verdict=[x,y,z].some(v=>Math.abs(v)>1)?0:Math.min(x,y,z);
   verify(policy.authOwnerK3(x,y,z),verdict);
   verify(envelope.k3MemAdmit(x,y,z,0,0,1),verdict);
   verify(life.k3LifeAdmit(...Array(12).fill(1),0,0,1,x,y),tri(x,y));
   for(const e of vals){
    const clock=!valid(e)||Math.abs(x)!==1||Math.abs(z)!==1||y===0||y< -1||y>3?0:x===1&&y>0&&z===-1?-1:e;
    verify(b5.k5Clock(x,y,z,e),clock);
    verify(check(policy,{pureToken:x,clockClass:y,declared:z,evidence:e}),clock);
    const custody=e!==1||!valid(x)||y<=0||z<=0?0:deny(x&&y<=z);
    verify(life.k3LifeCustody(x,y,z,e),custody);
    verify(check(policy,{tracked:x,amount:y,maxCopy:z,evidence:e}),custody);
   }
  }
 }
 assert.ok(allow>0);
 t.diagnostic(JSON.stringify({cells,allow,badAllows:0,traps:0,rustBounds:position,gridMs:performance.now()-at}));
});

test("M01 through M20 and packed reply refusal",()=>{
 const refusals=[{cleanupDone:0},{classToken:2},{generation:2147483646,expectedGeneration:2147483646},
 {releaseTick:1},{tracked:0},{generation:1},{stuckBytes:1},{retainedHandles:3},{leases:1},
 {nowTick:2},{worker:1},{restart:-1},{resetRef:1},{eraseProven:0},{aliasExpired:1},
 {expectedOwner:2},{expectedAllocation:3},{consumedCount:2},{quarantineBytes:2},{evidence:0}];
 assert.equal(check(policy,{}),1);
 refusals.forEach((o,i)=>assert.equal(check(policy,o),i===19?0:-1,"M"+(i+1)));
 for(const classToken of [2,3,4,5])assert.equal(check(policy,{classToken}),-1);
 for(let op=0;op<=6;op++)for(const reply of [2,100,110,111])assert.equal(check(policy,{op,reply}),-1);
 assert.equal(check(policy,{reply:-128,stuckBytes:1}),-1);
 assert.equal(check(policy,{reply:0,stuckBytes:1}),-1);
 assert.equal(check(policy,{evidence:0,clockClass:1,declared:-1}),-1);
});

test("independent lifecycle denial survives each ambiguous wire observation",()=>{
 for(const wire of ["cli","reply","restart"]){
  assert.equal(check(policy,{[wire]:-128}),0,wire);
  for(const denial of [{stuckBytes:1},{cleanupDone:0},{eraseProven:0},
    {quarantineBytes:2},{consumedCount:2}]){
   assert.equal(check(policy,{[wire]:-128,...denial}),-1,JSON.stringify([wire,denial]));
  }
 }
 assert.equal(check(policy,{cli:-128,reply:-128,restart:-128}),0);
 assert.equal(check(policy,{cli:-128,reply:-128,restart:-128,stuckBytes:1}),-1);
 assert.equal(check(policy,{reply:-128,op:7}),-1);
 assert.equal(check(policy,{reply:-128,op:-1}),-1);
});

function requestForOwner(changes={}) {
 const data=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")));
 const {chunk,used,ceiling,active,chunks,...request}=data;
 return {...request,bytes:chunk,...changes};
}
function measuredPort(){
 return createAccessPort(join(path(),"charges.db"),{
  page:4096,cap:8192,applicable:8192,outside:0,slots:1,measured:1,expires:Date.now()+30000
 },0);
}

test("a memory request alone never grants authority",()=>{
 const a=createOwner(join(path(),"no-grant.jsonl"),1,4,2);
 const result=a.consume(requestForOwner());
 const handle=a.handle();
 a.close();
 assert.equal(result,-1);
 assert.equal(handle.exit,-1);
});

const validAcl=Object.freeze({owner:1,allocation:4,generation:2,op:0,grant:1,complete:1,current:1,
 authoritative:1,applicable:1,effectAuth:1});

test("journal write and sync failures return refusal and keep the charge",async()=>{
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("import.meta.url",JSON.stringify(url.href));
 for(const [before,after] of [
  ["observeHostIO(()=>writeSync(fd,b))","observeHostIO(()=>writeSync(-1,b))"],
  ["observeHostIO(()=>fsyncSync(fd))","observeHostIO(()=>fsyncSync(-1))"],
 ]){
  assert.equal(source.split(before).length-1,1);
  const edited=source.replace(before,after);
  const api=await import("data:text/javascript;base64,"+Buffer.from(edited).toString("base64"));
  const dir=path(),file=join(dir,"journal");
  const port=api.createAccessPort(join(dir,"ledger"),{
   page:4096,cap:8192,applicable:8192,outside:0,slots:1,measured:1,expires:Date.now()+30000
  },0);
  const owner=api.createOwner(file,1,4,2,port);
  const request=requestForOwner(),issued=port.decide(owner,request,validAcl);
  assert.equal(issued.exit,1);
  const anchor=owner.anchor();
  assert.equal(owner.consume(request),-1);
  assert.equal(api.verifyJournal(file,anchor),false);
  assert.equal(port.cancel(issued.ticket).exit,-1);
  assert.equal(owner.close(),1);
  port.close();
 }
});

test("journal creation and close failures return explicit refusal",async()=>{
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8").replaceAll("import.meta.url",JSON.stringify(url.href));
 const before="if(!observeHostIO(()=>closeSync(fd)).ok)return -1;";
 assert.equal(source.split(before).length-1,1);
 const after='if(!observeHostIO(()=>{closeSync(fd);throw Error("injected close failure");}).ok)return -1;';
 const api=await import("data:text/javascript;base64,"+Buffer.from(source.replace(before,after)).toString("base64"));
 const dir=path();
 const port=api.createAccessPort(join(dir,"ledger"),{page:4096,cap:8192,applicable:8192,outside:0,slots:1,measured:1,expires:Date.now()+30000},0);
 const missing=api.createOwner(join(dir,"missing","journal"),1,4,2,port);
 assert.equal(missing.handle().exit,-1);
 assert.equal(missing.close(),-1);
 const owner=api.createOwner(join(dir,"journal"),1,4,2,port);
 assert.equal(owner.handle().generation,2);
 assert.equal(owner.close(),-1);
 assert.equal(owner.close(),-1);
 port.close();
});

test("RD-3579 authority, evidence and actual effects are separate",t=>{
 const port=measuredPort();
 const a=createOwner(join(path(),"access.jsonl"),1,4,2,port);
 const cases=[
  ["absent",{grant:-1},-1,-1,-1,0],
  ["unavailable",{grant:-1,complete:0},0,0,-1,0],
  ["stale",{current:-1},0,0,-1,0],
  ["wrong scope",{applicable:-1},0,0,-1,0],
  ["untrusted",{authoritative:0},0,0,-1,0],
  ["missing effect",{effectAuth:0},1,0,-1,0],
  ["effect denied",{effectAuth:-1},1,-1,-1,0],
  ["authorised",{},1,1,1,1],
 ];
 for(const [name,changes,entitlement,permission,exit,effects] of cases){
  const before=a.handle().generation;
  const result=port.decide(a,requestForOwner(),{...validAcl,...changes});
  const actual=[result.entitlement,result.permission,result.exit,a.handle().generation-before];
  assert.deepEqual(actual,[entitlement,permission,exit,effects],name);
  t.diagnostic(JSON.stringify({name,entitlement,permission,exit,effects}));
 }
 assert.equal(port.decide(a,requestForOwner(),validAcl).exit,-1);
 assert.equal(a.handle().generation,3);
 assert.equal(a.anchor().count,1);
 a.close();
 assert.equal(port.decide(a,requestForOwner(),validAcl).exit,-1);
 port.close();
});

test("binding, invalid inputs, UNKNOWN and denial withhold without advancing",()=>{
 const port=measuredPort();
 const a=createOwner(join(path(),"binding.jsonl"),1,4,2,port);
 const request=requestForOwner();
 let calls=0;
 const getter={...validAcl,get grant(){calls++;return 1;}};
 const proxy=new Proxy(validAcl,{ownKeys(){calls++;return [];}});
 assert.equal(createAccessPort().decide(a,request,validAcl).exit,-1);
 assert.equal(a.consume(request,validAcl),-1);
 for(const input of [{},getter,proxy,...["owner","allocation","generation","op"].map(k=>({...validAcl,[k]:9})),
  ...[4294967297,-128,2,-2,"1",1.5,true,1n].map(grant=>({...validAcl,grant}))]){
  assert.equal(port.decide(a,request,input).exit,-1);
 }
 assert.equal(calls,0);
 for(const [changes,expected] of [[{evidence:0},0],[{reply:-128},0],[{stuckBytes:1},-1]]){
  const row=port.decide(a,requestForOwner(changes),validAcl);
  assert.equal(row.memory,expected);
  assert.equal(row.exit,-1);
 }
 assert.equal(a.handle().generation,2);
 a.close();
 port.close();
});

test("access artifact agrees with an independent exact-domain grid",async t=>{
 const wasm=await buildAccess();
 assert.deepEqual(wasm,readFileSync(new URL("../../wasm/owner_access.wasm",import.meta.url)));
 const policy=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
 let cells=0,allow=0;
 for(const grant of vals)for(const complete of vals)for(const current of vals)
 for(const authority of vals)for(const applicable of vals){
  const acl=[grant,complete,current,authority,applicable];
  const usable=complete===1 && current===1 && authority===1 && applicable===1;
  const known=usable && [-1,0,1].includes(grant);
  assert.equal(policy.memoryEntitlementK3(...acl),known?grant:0);
  for(const effect of vals){
   const both=known && [-1,0,1].includes(effect);
   const permission=both?Math.min(grant,effect):0;
   assert.equal(policy.k3AclEvaluate(...acl,effect),permission);
   for(const memory of vals){
    const expected=usable && grant===1 && effect===1 && memory===1?1:-1;
    const actual=policy.memoryEffectExitK3(...acl,effect,memory);
    assert.equal(actual,expected);
    cells++;
    if(actual===1)allow++;
   }
  }
 }
 assert.equal(cells,2097152);
 assert.equal(allow,1);
 t.diagnostic(JSON.stringify({accessCells:cells,allow,badAllows:0,traps:0}));
});

test("RD-3579 controls detect collapsed absence and bypassed gates",async t=>{
 const src=accessSource();
 const controls=[
  ["absence as UNKNOWN","return grant\n}","if grant == -1 { return 0 }\n  return grant\n}",
   "memoryEntitlementK3",[-1,1,1,1,1],-1,0],
  ["incomplete ACL","if completeness != 1 { return 0 }","if completeness == -1 { return 0 }",
   "memoryEffectExitK3",[1,0,1,1,1,1,1],-1,1],
  ["missing effect","k3AclAnd(1, effectAuth)","k3AclAnd(1, 1)",
   "memoryEffectExitK3",[1,1,1,1,1,0,1],-1,1],
  ["memory bypass","k3AclAnd(permission, memoryDecision)","k3AclAnd(permission, 1)",
   "memoryEffectExitK3",[1,1,1,1,1,1,-1],-1,1],
  ["wildcard grants","_ => return -1","_ => return 1",
   "memoryEffectExitK3",[1,1,1,1,1,1,0],-1,1],
 ];
 const base=load("../../wasm/owner_access.wasm");
 for(const [name,find,replace,id,args,expected,wrong] of controls){
  assert.equal(src.split(find).length,2,name);
  const {exports}=await compile(src.replace(find,replace),"owner-access.fungi");
  assert.equal(base[id](...args),expected,name);
  assert.equal(exports[id](...args),wrong,name);
  assert.notEqual(wrong,expected,name);
 }
 t.diagnostic(JSON.stringify({caught:controls.length,controls:controls.map(c=>c[0])}));
});

test("generation reuse appends durable linked refusals and fails closed on tampering",()=>{
 const dir=path(),file=join(dir,"refusals.jsonl");
 const port=measuredPort();
 const a=createOwner(file,1,4,2,port);
 try{
  const request=requestForOwner();
  assert.equal(port.decide(a,request,validAcl).exit,1);
  assert.equal(a.consume(request),-1);
  assert.equal(a.consume({...request,consumed:1,generation:3}),-1);
  const anchor=a.anchor();assert.equal(anchor.count,2);
  assert.ok(verifyJournal(file,anchor));
  const text=readFileSync(file,"utf8"),records=text.trimEnd().split("\n");
  assert.equal(JSON.parse(records[0]).expectedGen,3);
  assert.equal(JSON.parse(records[0]).observedGen,2);
  for(const [i,variant] of [records[0]+"\n",text.replace('"verdict":-1','"verdict":1'),records.reverse().join("\n")+"\n"].entries()){
   const bad=join(dir,"altered-"+i);writeFileSync(bad,variant);assert.equal(verifyJournal(bad,anchor),false);
  }
  assert.equal(a.consume({...request,generation:4294967299}),-1);
  const duplicate=createOwner(file,1,4,3);
  assert.equal(duplicate.handle().exit,-1);
  assert.equal(duplicate.close(),-1);
 }finally{a.close();port.close();}
});

test("behavioral adversaries in isolated compiler inputs",async t=>{
 const src=link();
 const variants=[
 ["M03 terminal generation","return k3LifeGeneration(generation, 2147483646, evidence)","return k3LifeGeneration(generation, 2147483647, evidence)",{},"k3LifeM03Generation",[2147483646,1]],
 ["expiry equality","nowTicks >= deadlineTicks","nowTicks > deadlineTicks",{"nowTick":2}],
 ["zero epoch","if epoch == 0 { return -1 }","if epoch == 0 { return 1 }",{},"k5Epoch",[0,1]],
 ["upper bound before subtraction","if index > limit { return -1 }","if index > limit { return 1 }",{},"k5Bounds",[5,2,4,1]],
 ["denial dominates missing","if a == -1 { return -1 }","if a == -1 { return 0 }",{},"k3MemAnd",[-1,0]],
 ["wire before refusal","if reply == -128 { return 0 }","if reply == -128 { return 1 }",{},"ownerOpsK3",[0,-128,1]],
 ["out of domain","if v > 1 { return 0 }","if v > 2 { return 0 }",{},"k3MemDomainOk",[2]],
 ["cancelled","if cancelRequested == 1 { return -1 }","if cancelRequested == 1 { return 1 }",{},"k3MemCancel",[1,0]],
 ["active worker","if workerActiveOnCancel == 1 { return -1 }","if workerActiveOnCancel == 1 { return 1 }",{},"k3MemCancel",[0,1]],
 ["stage AND to OR","k3LifeAnd(stages, authV)","k3LifeOr(stages, authV)",{"cleanupDone":0}],
 ["untracked copy","if copyTracked == 0 { return -1 }","if copyTracked == 0 { return 1 }",{"tracked":0}],
 ["quarantine","if stuckBytes > 0 { return -1 }","if stuckBytes > 0 { return 1 }",{"stuckBytes":1}],
 ["M18 drop","k3LifeAnd(consumedV, quarantineV)","k3LifeAnd(1, quarantineV)",{"consumedCount":2}],
 ["M19 drop","k3LifeAnd(consumedV, quarantineV)","k3LifeAnd(consumedV, 1)",{"quarantineBytes":2}],
 ["M04 skipped wipe","wipeTick >= releaseTick","wipeTick > releaseTick",{"wipeTick":2}],
 ["M09 simultaneous lease","liveLeaseCount >= 1","liveLeaseCount > 1",{"leases":1}],
 ["M13 reset","if refRetained == 1 { return -1 }","if refRetained == 1 { return 1 }",{"resetRef":1}],
 ["M14 erase","if eraseProven == 0 { return -1 }","if eraseProven == 0 { return 1 }",{"eraseProven":0}],
 ["M15 expired alias","if aliasExpired == 1 { return -1 }","if aliasExpired == 1 { return 1 }",{"aliasExpired":1}],
 ["signature width","if width != 64 { return 0 }","if width != 32 { return 0 }",{},"k5U64",[0,0,1,64,1,1]],
 ["child ceiling","if childSteps > parentSteps { return -1 }","if childSteps > parentSteps { return 1 }",{"steps":3}],
 ["active chunk","if activeChunks >= maxChunks { return -1 }","if activeChunks > maxChunks { return -1 }",{"active":1}],
 ["reuse receipt","if sequence != prior + 1 { return -1 }","if sequence != prior + 1 { return 1 }",{},"admitRefusalRecordK3",[2,2,-1,1,1,1]],
 ["strict ops","if reply != 1 { return -1 }","if reply != 1 { return 1 }",{"reply":110}],
 ["clock","if effectDeclared == -1 {","if effectDeclared == 1 {",{"declared":-1,"clockClass":1}],
 ["generation wrap","if generation >= maxGeneration { return -1 }","if generation > maxGeneration { return -1 }",{},"k3MemIdentityNext",[1,1,1,1,2147483646,2147483646,1]],
 ["M01 incomplete cleanup","if cleanupDone == 0 { return -1 }","if cleanupDone == 0 { return 1 }",{"cleanupDone":0}],
 ["M08 handle bound","if retainedHandles > maxHandles { return -1 }","if retainedHandles > maxHandles { return 1 }",{"retainedHandles":3}],
 ["M12 uncertain restart","if releaseState == 0 { return 0 }","if releaseState == 0 { return 1 }",{"restart":0}],
 ["M20 evidence","if evidence != 1 { return 0 }\n  return 1\n}\n\npure flow k3LifeAdmit","if evidence != 1 { return 1 }\n  return 1\n}\n\npure flow k3LifeAdmit",{},"k3LifeM20Complete",[0]]
 ];
 const killed=[];
 for(const [label,from,to,over,name,args] of variants){
  assert.ok(src.includes(from),label+" missing witness");
  const mutated=await compile(src.replace(from,to),"mutated.fungi");
  const probe=x=>name?x[name](...args):check(x,over);
  assert.notEqual(probe(mutated.exports),probe(policy),label);
  if(name==="k5Bounds")assert.equal(check(mutated.exports,{index:5}),-1,"independent foreign-span refusal");
  killed.push(label);
 }
 t.diagnostic(JSON.stringify({killed:killed.length,total:variants.length,names:killed}));
});

test("closed owner and malformed legacy intake return explicit refusal",()=>{
 const port=measuredPort(),owner=createOwner(join(path(),"journal"),1,4,2,port);
 assert.equal(owner.handle().generation,2);
 let reads=0;
 const request=requestForOwner();
 Object.defineProperty(request,"generation",{enumerable:true,get(){reads++;return 2;}});
 assert.equal(owner.consume(request),-1);
 assert.equal(reads,0);
 assert.equal(owner.consume(new Proxy({},{})),-1);
 assert.equal(owner.close(),1);
 assert.equal(owner.handle().exit,-1);
 assert.equal(owner.anchor().exit,-1);
 assert.equal(owner.consume(requestForOwner()),-1);
 return assert.equal(port.close(),1);
});
