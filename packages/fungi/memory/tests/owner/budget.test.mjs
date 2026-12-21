import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {createAccessPort,createOwner} from "../../host/owner.mjs";
import {budgetSource,buildBudget} from "../../wasm/budget.mjs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const page=4096,full=67108864;
const path=()=>mkdtempSync(join(tmpdir(),"page-budget-"));
const profile=changes=>({page,cap:full,applicable:full,outside:0,slots:2,measured:1,expires:Date.now()+30000,...changes});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};
const real={createOwner,createAccessPort};
function fixture(t,config={},api=real,db=join(path(),"account.db"),previous=0){
 const port=api.createAccessPort(db,profile(config),previous);
 const owners=new Map();
 t.after(()=>{
  for(const owner of owners.values())owner.close();
  return port.close();
 });
 function reserve(allocation,bytes,extra={},evidence={}){
  if(!owners.has(allocation))owners.set(allocation,api.createOwner(join(path(),"audit"),previous+1,allocation,1,port));
  const owner=owners.get(allocation);
  const h=owner.handle();
  return port.decide(owner,{...fields,...h,bytes,...extra},{...acl,...h,...evidence});
 }
 return {port,reserve,db};
}

test("pre-dispatch full refusal and exact one-time non-exposure cancellation",t=>{
 const {port,reserve}=fixture(t);
 assert.equal(reserve(1,full+1).exit,-1);
 const a=reserve(1,full);
 assert.equal(a.charge,full);
 for(const size of [1,full])assert.equal(reserve(2,size).exit,-1);
 assert.deepEqual(port.inspect(),{epoch:1,used:full,active:1,issued:1,quarantined:0,exit:1});
 assert.equal(port.cancel({...a.ticket}).exit,-1);
 assert.equal(port.cancel(a.ticket).exit,1);
 const b=reserve(1,full);
 assert.equal(b.exit,1);
 assert.equal(port.cancel(a.ticket).exit,-1);
 assert.equal(port.inspect().used,full);
 assert.equal(port.cancel(b.ticket).exit,1);
 assert.equal(port.inspect().used,0);
});

test("round each mapping, bind generation, refuse fabricated totals and bad widths",t=>{
 const {port,reserve}=fixture(t,{cap:3*page});
 for(const key of ["chunk","ceiling","used","active","chunks"])assert.equal(reserve(1,1,{[key]:0}).exit,-1);
 for(const n of [0,-1,1.25,2**32+1,2147479553,2147483647,Number.POSITIVE_INFINITY,1n,"1",true,-0])
  assert.equal(reserve(1,n).exit,-1);
 assert.equal(reserve(1,1,{evidence:0}).exit,-1);
 assert.equal(reserve(1,1,{},{current:0}).exit,-1);
 assert.equal(port.inspect().issued,0);
 const a=reserve(1,8193);
 assert.equal(a.charge,12288);
 assert.equal(reserve(2,1).exit,-1);
 assert.equal(port.cancel(a.ticket).exit,1);
 const duplicate=createOwner(join(path(),"other"),1,1,1,port);
 const h=duplicate.handle();
 assert.equal(port.decide(duplicate,{...fields,...h,bytes:1},{...acl,...h}).exit,-1);
 duplicate.close();
 for(const n of [1,3])assert.equal(reserve(1,n).charge,page);
 assert.equal(port.inspect().used,2*page);
 assert.equal(reserve(2,1).exit,-1);
 assert.equal(port.inspect().issued,3);
});

test("missing profile, stale evidence, unsafe page, shared identity and impossible ceilings withhold",t=>{
 for(const p of [{measured:0},{page:8192},{cap:full+1},{outside:page},{slots:0},{applicable:0},
  {slots:2**32+1},{cap:0},{cap:1.5},{expires:Date.now()-1}]){
  const {port,reserve}=fixture(t,p);
  assert.equal(reserve(1,1).exit,-1);
  assert.equal(port.inspect().exit,-1);
 }
 const {reserve}=fixture(t,{cap:full-page,outside:page});
 assert.equal(reserve(1,full).exit,-1);
 assert.equal(reserve(1,full-page).exit,1);
});

test("restart fences the previous controller and keeps every unsettled page",t=>{
 const a=fixture(t,{cap:page});
 const one=a.reserve(1,1);
 assert.equal(one.exit,1);
 assert.equal(a.port.run(one.ticket,"unverified").exit,-1);
 for(const prev of [0,2])assert.equal(createAccessPort(a.db,profile({cap:page}),prev).inspect().exit,-1);
 assert.equal(createAccessPort(join(path(),"lost"),profile(),1).inspect().exit,-1);
 const b=fixture(t,{cap:page},real,a.db,1);
 assert.equal(a.port.cancel(one.ticket).exit,-1);
 assert.equal(a.reserve(2,1).exit,-1);
 assert.equal(b.port.cancel(one.ticket).exit,-1);
 assert.equal(b.reserve(1,1).exit,-1);
 assert.deepEqual(b.port.inspect(),{epoch:2,used:page,active:1,quarantined:1,issued:1,exit:1});
});

// A single controller serialises both IPC deliveries. No child opens the store.
test("two child processes race for the last page",{timeout:15000},async t=>{
 const {port,reserve}=fixture(t,{cap:page});
 const children=[1,2].map(()=>spawn(process.execPath,["-e",
  'process.once("message",()=>process.send(1,()=>process.disconnect()));process.send("ready")'],
  {env:{},stdio:["ignore","ignore","ignore","ipc"],timeout:6000,killSignal:"SIGKILL"}));
 const receive=c=>new Promise(resolve=>c.once("message",resolve));
 const closed=children.map(c=>new Promise(resolve=>c.once("exit",resolve)));
 assert.deepEqual(await Promise.all(children.map(receive)),["ready","ready"]);
 const replies=children.map((c,i)=>receive(c).then(n=>reserve(i+1,n).exit));
 for(const child of children)child.send("now");
 assert.deepEqual((await Promise.all(replies)).sort(),[-1,1]);
 assert.deepEqual(await Promise.all(closed),[0,0]);
 assert.equal(port.inspect().used,page);
 assert.equal(port.inspect().issued,1);
});

test("960 identical RD-1673 comparisons through the shipped debit and linked envelope",async t=>{
 const bytes=await buildBudget();
 assert.deepEqual(bytes,readFileSync(new URL("../../wasm/owner_budget.wasm",import.meta.url)));
 const g=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 let cells=0,allows=0;
 for(const cap of [page,3*page,full])for(const n of [1,page-1,page,page+1,8193,full-1,full,full+1])
 for(const held of [0,page,cap-page,cap,cap+page])for(const slots of [0,1,2,3])for(const known of [0,1]){
  const cost=Number((BigInt(n)+4095n)/4096n*4096n);
  const expected=known===0?0:held+cost<=cap&&slots<2?1:-1;
  assert.equal(g.ownerPageCharge(n,page),cost);
  assert.equal(g.ownerDebitK3(n,page,held,cap,slots,2,known),expected);
  if(expected===1)allows++;
  cells++;
 }
 assert.equal(cells,960);
 assert.equal(g.ownerPageCharge(2147479552,page),2147479552);
 assert.equal(g.ownerPageCharge(2147479553,page),0);
 for(const state of [-1,0,1,2,3,4,5,6])for(let mask=0;mask<64;mask++){
  const flags=Array.from({length:6},(_,i)=>(mask>>i)&1);
  const [bound,unused,wipe,read,unmap,close]=flags;
  const ok=bound&&unmap&&close&&((state===1&&unused)||(state===3&&wipe&&read));
  assert.equal(g.ownerRefundExit(state,...flags),ok?1:-1);
 }
 t.diagnostic(JSON.stringify({cells,allows,refundCells:512,badAllows:0,traps:0}));
});

test("mutations of rounding, budget and release guards change the verdict",async t=>{
 const src=budgetSource();
 const controls=[
  ["tail","return bytes + (4096 - tail)","return bytes","ownerPageCharge",[8193,page],12288],
  ["room","if chunkBytes > roomBytes { return -1 }","if chunkBytes > roomBytes { return 1 }","ownerDebitK3",[1,page,page,page,1,2,1],-1],
  ["slot","if activeChunks >= maxChunks","if activeChunks > maxChunks","ownerDebitK3",[1,page,0,page,2,2,1],-1],
  ["foreign","if sameTicket != 1","if sameTicket == -1","ownerRefundExit",[3,0,0,1,1,1,1],-1],
  ["untouched","if proof != 1","if proof == -1","ownerRefundExit",[1,1,0,0,0,1,1],-1],
  ["wipe","if wiped != 1","if wiped == -1","ownerRefundExit",[3,1,0,0,1,1,1],-1],
  ["readback","if readBack != 1","if readBack == -1","ownerRefundExit",[3,1,0,1,0,1,1],-1],
  ["unmap","if unmapped != 1","if unmapped == -1","ownerRefundExit",[3,1,0,1,1,0,1],-1],
  ["close","if closed != 1","if closed == -1","ownerRefundExit",[3,1,0,1,1,1,0],-1],
  ["replay","_ => return -1","_ => return 1","ownerRefundExit",[5,1,1,1,1,1,1],-1]
 ];
 const {exports:base}=await compile(src,"owner-budget.fungi");
 for(const [name,before,after,key,args,want] of controls){
  assert.equal(src.split(before).length,2,name);
  const {exports}=await compile(src.replace(before,after),"owner-budget.fungi");
  assert.equal(base[key](...args),want,name);
  assert.notEqual(exports[key](...args),want,name);
 }
 t.diagnostic(JSON.stringify({caught:controls.length,controls:controls.map(c=>c[0])}));
});

// Alter only the transport of an isolated, in-memory test copy. The shipped
// adapter has no injectable code path. Use real children for death and timeout.
async function interrupted(mode) {
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=readFileSync(url,"utf8");
 const body={
  death:"process.exit(19)",
  timeout:"setTimeout(()=>process.exit(0),15000)",
  damaged:'console.log("BACKED wrong")',
  wipe:'console.log("BACKED "+process.argv.slice(1).join(" "));console.log("WIPE_FAILED")'
 }[mode];
 const patch=source.replaceAll("import.meta.url",JSON.stringify(url.href))
  .replace("const fd=openWorker(path);",'const fd=openSync(new URL('+JSON.stringify(url.href)+'),"r");')
  .replace('spawnSync("/proc/self/fd/3",quote,','spawnSync(process.execPath,["-e",'+JSON.stringify(body)+',...quote],')
  .replace("timeout:5000","timeout:"+(mode==="timeout"?100:4000));
 assert.ok(patch.includes("spawnSync(process.execPath,"));
 return await import("data:text/javascript;base64,"+Buffer.from(patch).toString("base64"));
}
const freshGrant={...acl,owner:1,allocation:1,generation:1};
test("death, timeout, malformed acknowledgement and failed wipe never return capacity",async t=>{
 for(const mode of ["death","timeout","damaged","wipe"]){
  const api=await interrupted(mode);
  const {port,reserve,db}=fixture(t,{cap:page},api);
  const a=reserve(1,1);
  assert.equal(port.run(a.ticket,"fixture").exit,-1);
  assert.equal(port.run(a.ticket,"fixture",{...freshGrant,current:0}).exit,-1);
  assert.equal(port.run(a.ticket,"fixture",{...freshGrant,generation:2}).exit,-1);
  const result=port.run(a.ticket,"fixture",freshGrant);
  assert.deepEqual([result.exit,result.reason,result.cleanup],[-1,["death","timeout"].includes(mode)?"WORKER":"RECEIPT","QUARANTINED"],mode);
  assert.equal(port.cancel(a.ticket).exit,-1);
  assert.equal(port.run(a.ticket,"fixture",freshGrant).exit,-1);
  assert.equal(reserve(2,1).exit,-1);
  assert.equal(port.inspect().quarantined,1);
  assert.equal(port.close(),1);
  const b=fixture(t,{cap:page},real,db,1);
  assert.equal(b.reserve(1,1).exit,-1);
  assert.equal(b.port.inspect().quarantined,1);
  assert.equal(b.port.inspect().used,page);
 }
});

// The Linux diagnostic invokes this module directly with one verified binary.
// No environment variable can enable dispatch during the regular test sweep.
if(import.meta.main&&process.argv.length===3){
 test("pinned Linux child backs and cleans, then a fresh full reservation fits",t=>{
  const {port,reserve}=fixture(t);
  const worker=process.argv[2];
  for(const [index,n] of [8193,full,full].entries()){
   const a=reserve(1,n);
   assert.equal(a.exit,1);
   assert.equal(reserve(2,full).exit,-1);
   const proof={...freshGrant,generation:index+1};
   assert.equal(port.run(a.ticket,"unknown",proof).exit,-1);
   const result=port.run(a.ticket,worker,proof);
   assert.deepEqual(result,{exit:1,memory:1,reason:"BACKED",cleanup:"RELEASED"});
   assert.equal(port.inspect().used,0);
   assert.equal(port.run(a.ticket,worker,proof).exit,-1);
   assert.equal(port.cancel(a.ticket).exit,-1);
  }
  assert.equal(port.inspect().issued,3);
 });
}
