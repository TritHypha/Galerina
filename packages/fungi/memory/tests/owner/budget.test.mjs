import {withSimulatedDispatch} from "./simulated-dispatch.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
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
 assert.equal(reserve(1,1).charge,page);
 const overlap=reserve(1,3);
 assert.deepEqual([overlap.exit,overlap.memory,port.inspect().used],[-1,-1,page]);
 assert.equal(reserve(3,3).charge,page);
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
  assert.equal(g.ownerDebitK3(n,page,held,cap,slots,2,known,1),expected);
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
  ["room","if chunkBytes > roomBytes { return -1 }","if chunkBytes > roomBytes { return 1 }","k3MemChunk",[page,page,page,1,2,1],-1],
  ["slot","if activeChunks >= maxChunks","if activeChunks > maxChunks","ownerDebitK3",[1,page,0,page,2,2,1,1],-1],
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
 const weakened=src.replace("if chunkBytes > roomBytes { return -1 }","if chunkBytes > roomBytes { return 1 }");
 const {exports:layered}=await compile(weakened,"owner-budget.fungi");
 assert.equal(layered.ownerDebitK3(1,page,page,page,1,2,1,1),-1,"independent reservation bound");
 const both=weakened.replace("if reserved > remaining { return -1 }","if reserved > remaining { return 1 }");
 const {exports:combined}=await compile(both,"owner-budget.fungi");
 assert.equal(combined.ownerDebitK3(1,page,page,page,1,2,1,1),-1,"whole-request remainder still refuses");
 const allBounds=both.replace("if afterSnapshots < 0 { return -1 }","if afterSnapshots < 0 { return 1 }");
 assert.notEqual(allBounds,both);
 const {exports:unbounded}=await compile(allBounds,"owner-budget.fungi");
 assert.equal(unbounded.ownerDebitK3(1,page,page,page,1,2,1,1),1,"all three byte bounds weakened");
 t.diagnostic(JSON.stringify({caught:controls.length,controls:controls.map(c=>c[0])}));
});

// Alter only the transport of an isolated, in-memory test copy. The shipped
// adapter has no injectable code path. Use real children for death and timeout.
async function interrupted(mode) {
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const source=withSimulatedDispatch(readFileSync(url,"utf8").replaceAll("\r",""));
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

// The clock belongs to a private, in-memory copy of the host. The real clock,
// controller interface and worker are never patched by these tests.
async function timedController(dispatch=false){
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const original=withSimulatedDispatch(readFileSync(url,"utf8").replaceAll("\r",""));
 let copy=original.replaceAll("import.meta.url",JSON.stringify(url.href))
  .replaceAll("Date.now()","testClock.wall")
  .replaceAll("hrtime.bigint()","testClock.tick")
  .replace('return witness.gate.ownerWitnessExit(observe());',
   'if(testClock.expireOnProof)testClock.tick=2000000000n; return witness.gate.ownerWitnessExit(observe());');
 assert.ok(copy.includes("testClock.expireOnProof"));
 if(dispatch){
  // Drive just the receipt protocol. No external process can start in this copy.
  copy=copy.replace("const fd=openWorker(path);",'const fd=openSync(new URL('+JSON.stringify(url.href)+'),"r");')
   .replace('db.exec("BEGIN IMMEDIATE");','db.exec("BEGIN IMMEDIATE");if(testClock.when==="locked")testClock.tick=2000000000n;')
   .replace('  tickets.delete(ticket);\n  if(!fresh())','  tickets.delete(ticket);\n  if(testClock.when==="committed")testClock.tick=2000000000n;\n  if(!fresh())')
   .replace('  function move(){','  function move(){if(testClock.when==="settled"&&to===5)testClock.tick=2000000000n;')
   .replace(/const result=spawnSync\("\/proc\/self\/fd\/3",quote,[\s\S]*?\}\);/,[
    'testClock.calls++;',
    'if(testClock.when==="acknowledged")testClock.tick=2000000000n;',
    'const reply=quote.join(" ");',
    'const result={status:0,stderr:"",stdout:"BACKED "+reply+"\\nCLEANED "+reply+"\\n"};'
   ].join("\n"));
  assert.equal(copy.includes("spawnSync("),false);
  assert.ok(copy.includes("testClock.calls++"));
 }
 const code='export const testClock={wall:100000,tick:1000000000n,calls:0};\n'+copy;
 return await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64")+"#"+(++instance));
}
let instance=0;

// A new request can present a new generation while the old ticket still
// holds the same allocation. There must be spare capacity in these probes.
test("M03 and M09 keep the first reservation usable and deny a new generation until release",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:110000,cap:2*page},api);
 const first=reserve(1,1);
 assert.equal(first.exit,1);
 const prior=port.inspect();
 for(const extra of [{op:0},{op:0,evidence:0},{op:1,leases:0},{op:0,leases:-1},{op:0,leases:1}]){
  const blocked=reserve(1,1,extra,{op:extra.op});
  assert.deepEqual([blocked.memory,blocked.exit,blocked.reason],[-1,-1,"WITHHELD"]);
  assert.equal(Object.hasOwn(blocked,"ticket"),false);
  assert.deepEqual(port.inspect(),prior);
  continue;
 }
 assert.equal(api.testClock.calls,0);
 assert.equal(port.run(first.ticket,"fixture",freshGrant).exit,1);
 assert.equal(port.run(first.ticket,"fixture",freshGrant).exit,-1);
 assert.equal(port.cancel(first.ticket).exit,-1);
 assert.equal(port.inspect().used,0);
 assert.equal(api.testClock.calls,1);
 // Occupancy is clear. A contrary or missing declaration still withholds.
 assert.equal(reserve(1,1,{leases:1}).memory,-1);
 assert.equal(reserve(1,1,{leases:-1}).memory,0);
 const second=reserve(1,1);
 assert.equal(second.exit,1);
 assert.equal(port.run(second.ticket,"fixture",freshGrant).exit,-1);
 assert.equal(port.run(second.ticket,"fixture",{...freshGrant,generation:2}).exit,1);
 assert.equal(api.testClock.calls,2);
 return assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,issued:2,quarantined:0,exit:1});
});

test("M03 and M09 withhold a quarantined allocation despite a free page across restarts",t=>{
 const limits={cap:2*page};
 const source=fixture(t,limits);
 const pending=source.reserve(7,1);
 assert.equal(pending.exit,1);
 for(const previous of [1,2,3]){
  const {port,reserve}=fixture(t,limits,real,source.db,previous);
  const before=port.inspect();
  assert.deepEqual(before,{epoch:previous+1,used:page,active:1,issued:previous,quarantined:1,exit:1});
  const blocked=reserve(7,1,{leases:0,restart:1});
  assert.deepEqual([blocked.memory,blocked.exit,blocked.reason],[-1,-1,"WITHHELD"]);
  assert.equal(port.cancel(pending.ticket).exit,-1);
  assert.deepEqual(port.inspect(),before);
  const allowed=reserve(8,1);
  assert.equal(allowed.exit,1);
  assert.equal(port.cancel(allowed.ticket).exit,1);
  assert.deepEqual(port.inspect(),{...before,issued:previous+1});
  continue;
 }
 return assert.equal(source.port.cancel(pending.ticket).exit,-1);
});

// Substitute observations only in a private copy. No malformed result
// can silently become an empty allocation at the i32 conversion boundary.
async function changedLedger(from,to,proofLimit=4096){
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const original=readFileSync(url,"utf8").replaceAll("\r","");
 assert.equal(original.split(from).length,2);
 assert.ok(proofLimit===2||proofLimit===4096);
 const limited=original.replace("const MAX=4096;","const MAX="+proofLimit+";");
 const variant=limited.replace(from,to).replaceAll("import.meta.url",JSON.stringify(url.href));
 return await import("data:text/javascript;base64,"+Buffer.from(variant).toString("base64"));
}

test("M09 withholds missing and invalid observations and retains known denial",async t=>{
 for(const observation of ["{}","false","{leases:-1}","{leases:0.5}","{leases:4097}","{leases:4294967296}","{leases:-0}"]){
  const api=await changedLedger("outstanding.get(allocation)",observation);
  const {reserve,port}=fixture(t,{},api);
  const unknown=reserve(1,1);
  assert.deepEqual([unknown.memory,unknown.exit],[0,-1],observation);
  assert.equal(reserve(1,1,{leases:1}).memory,-1);
  assert.equal(reserve(1,1,{amount:2}).memory,-1);
  assert.equal(port.inspect().issued,0);
  continue;
 }
 return;
});

test("M09 refuses again after worker failure when the allocation stays charged",async t=>{
 const api=await interrupted("damaged");
 const {reserve,port}=fixture(t,{cap:page*2},api);
 const first=reserve(1,1);
 assert.equal(first.exit,1);
 const failed=port.run(first.ticket,"fixture",freshGrant);
 assert.deepEqual([failed.exit,failed.reason,failed.cleanup],[-1,"RECEIPT","QUARANTINED"]);
 const held={epoch:1,used:page,active:1,issued:1,quarantined:1,exit:1};
 assert.deepEqual(port.inspect(),held);
 assert.equal(port.cancel(first.ticket).exit,-1);
 const retry=reserve(1,1,{leases:0,restart:1});
 assert.deepEqual([retry.memory,retry.exit],[-1,-1]);
 assert.deepEqual(port.inspect(),held);
 const other=reserve(2,1);
 assert.equal(other.exit,1);
 assert.equal(port.cancel(other.ticket).exit,1);
 return assert.deepEqual(port.inspect(),{...held,issued:2});
});

test("M09 detects changed allocation, state, composition and locking in loaded controllers",async t=>{
 const changes=[
  ["count","k3LifeM09Lease(row.leases,1)","k3LifeM09Lease(0,1)"],
  ["declaration","leaseEvidence(o.allocation)","ownerPolicy.gate.k3LifeM09Lease(o.leases,1)"],
  ["neighbour","outstanding.get(allocation)","outstanding.get(allocation+1)"],
  ["join","k3LifeAnd(assessed,actual)","k3MemOr(assessed,actual)"],
  ["pending","allocation=? AND state<>5","allocation=? AND state IN (2,3,4)"],
  ["quarantine","allocation=? AND state<>5","allocation=? AND state IN (1,2,3)"],
  ["epoch","allocation=? AND state<>5","allocation=? AND epoch=(SELECT epoch FROM controller) AND state<>5"],
  ["unlocked","if(db.isTransaction!==true)return 0;\n  const row=outstanding","if(db.isTransaction===true)return 0;\n  const row=outstanding"],
 ];
 for(const [name,from,to] of changes){
  const api=await changedLedger(from,to);
  const a=fixture(t,{},api);
  const start=a.reserve(1,1);
  if(name==="unlocked"){
   assert.deepEqual([start.memory,start.exit,a.port.inspect().issued],[0,-1,0]);
   continue;
  }
  assert.equal(start.exit,1,name);
  const retired=name==="quarantine"||name==="epoch";
  const peer=retired?fixture(t,{},api,a.db,1):a;
  const wrong=peer.reserve(1,1);
  assert.deepEqual([wrong.exit,wrong.memory,peer.port.inspect().used],[1,1,2*page],name);
  assert.equal(peer.port.cancel(wrong.ticket).exit,1);
  if(!retired)assert.equal(a.port.cancel(start.ticket).exit,1);
  continue;
 }
 return t.diagnostic(JSON.stringify({caught:changes.length,controls:changes.map(row=>row[0])}));
});

// A reservation attests only the earlier decision. Every dispatch reads the
// bound facts again. Report both K3 verdicts even when no worker can run.
test("RD-3579 dispatch distinguishes missing grants, incomplete evidence and missing effect authority",t=>{
 const {port,reserve}=fixture(t);
 const pending=reserve(1,1);
 assert.equal(pending.exit,1);
 const initial=port.inspect();
 const rows=[
  ["absent",{grant:-1},-1,-1],
  ["absent and effect unknown",{grant:-1,effectAuth:0},-1,-1],
  ["incomplete",{grant:-1,complete:0},0,0],
  ["stale",{current:-1},0,0],
  ["inapplicable",{applicable:0},0,0],
  ["untrusted",{authoritative:0},0,0],
  ["missing effect",{effectAuth:0},1,0],
  ["effect denied",{effectAuth:-1},1,-1]
 ];
 const observations=[];
 for(const [name,changes] of rows){
  const result=port.run(pending.ticket,"unverified",{...freshGrant,...changes});
  assert.deepEqual([result.exit,result.reason,result.memory,result.cleanup],[-1,"AUTHORITY",0,"PENDING"],name);
  assert.equal(Object.isFrozen(result),true);
  assert.deepEqual(port.inspect(),initial,name);
  observations.push([name,result.entitlement,result.permission]);
  t.diagnostic(JSON.stringify({name,result}));
 }
 assert.equal(port.run(pending.ticket,"unverified",{...freshGrant}).reason,"PLATFORM");
 assert.equal(port.cancel(pending.ticket).exit,1);
 assert.equal(port.cancel(pending.ticket).exit,-1);
 assert.equal(port.inspect().used,0);
 return assert.deepEqual(observations,rows.map(([name,,entitlement,permission])=>[name,entitlement,permission]));
});

test("RD-3579 dispatch rejects malformed evidence before calling any getter or worker",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:101000},api);
 const pending=reserve(1,1);
 assert.equal(pending.exit,1);
 const before=port.inspect();
 let reads=0;
 const getter={...freshGrant,get current(){reads++;return 1;}};
 const proxy=new Proxy(freshGrant,{ownKeys(){reads++;return [];}});
 const wrong=["owner","allocation","generation","op"].map(key=>({...freshGrant,[key]:7}));
 const grants=[-0,1.5,2**32+1,1n,true,"1"].map(grant=>({...freshGrant,grant}));
 for(const input of [{},getter,proxy,...wrong,...grants]){
  const r=port.run(pending.ticket,"fixture",input);
  assert.deepEqual([r.exit,r.entitlement,r.permission,r.memory,r.cleanup],[-1,0,0,0,"PENDING"]);
 }
 assert.equal(reads,0);
 assert.equal(api.testClock.calls,0);
 assert.deepEqual(port.inspect(),before);
 return assert.equal(port.cancel(pending.ticket).exit,1);
});

test("RD-3579 dispatch rechecks all 729 K3 combinations and issues only one effect",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:101000},api);
 const pending=reserve(1,1);
 assert.equal(pending.exit,1);
 const before=port.inspect();
 const trits=[-1,0,1];
 let cells=0,denied=0,unknown=0;
 // The only positive combination is deliberately last on this one-use ticket.
 for(const grant of trits)for(const complete of trits)for(const current of trits)
 for(const authoritative of trits)for(const applicable of trits)for(const effectAuth of trits){
  const proof={...freshGrant,grant,complete,current,authoritative,applicable,effectAuth};
  const usable=complete===1&&current===1&&authoritative===1&&applicable===1;
  const entitlement=usable?grant:0;
  const permission=usable?Math.min(grant,effectAuth):0;
  const r=port.run(pending.ticket,"fixture",proof);
  cells++;
  if(permission===1){
   assert.equal(cells,729);
   assert.deepEqual([r.exit,r.memory,r.reason,r.cleanup],[1,1,"BACKED","RELEASED"]);
   continue;
  }
  assert.deepEqual([r.entitlement,r.permission,r.exit,r.cleanup],[entitlement,permission,-1,"PENDING"]);
  assert.equal(api.testClock.calls,0);
  if(permission===-1)denied++;
  if(permission===0)unknown++;
 }
 assert.deepEqual([cells,denied,unknown,api.testClock.calls],[729,5,723,1]);
 assert.equal(port.run(pending.ticket,"fixture",freshGrant).exit,-1);
 assert.equal(port.cancel(pending.ticket).exit,-1);
 assert.equal(api.testClock.calls,1);
 assert.deepEqual(port.inspect(),{...before,used:0,active:0});
 return t.diagnostic(JSON.stringify({cells,denied,unknown,effects:api.testClock.calls,badAllows:0,traps:0}));
});

test("clock intake rejects bad origins and horizons before creating state",async t=>{
 for(const [wall,tick,expires] of [
  [100000,0n,100000],[100000,0n,160001],[100000,0n,100000.5],
  [100000,0n,4295067297],[100000.5,0n,101000],[100000,-1n,101000],[100000,7,101000]
 ]){
  const api=await timedController();
  api.testClock.wall=wall;
  api.testClock.tick=tick;
  const {port,db}=fixture(t,{expires},api);
  assert.deepEqual([port.inspect().exit,port.inspect().memory],[-1,0]);
  assert.equal(existsSync(db),false);
  assert.equal(existsSync(db+".issuer"),false);
 }
 const {port,reserve}=fixture(t,{expires:160000},await timedController());
 const a=reserve(1,1);
 assert.equal(a.exit,1);
 return assert.equal(port.cancel(a.ticket).exit,1);
});

test("absent, truncated or altered clock modules withhold before creating state",async t=>{
 const url=new URL("../../host/owner.mjs",import.meta.url);
 const original=readFileSync(url,"utf8");
 const bytes=readFileSync(new URL("../../wasm/owner_window.wasm",import.meta.url));
 const changed=Buffer.from(bytes);
 changed[changed.length-1]^=1;
 for(const variant of ["absent","short","altered"]){
  const file=join(path(),"candidate.wasm");
  if(variant!=="absent")writeFileSync(file,variant==="short"?bytes.subarray(1):changed,{flag:"wx"});
  const copy=original.replace('new URL("../wasm/owner_window.wasm",import.meta.url)',JSON.stringify(file))
   .replaceAll("import.meta.url",JSON.stringify(url.href));
  assert.ok(copy.includes(JSON.stringify(file)));
  const api=await import("data:text/javascript;base64,"+Buffer.from(copy).toString("base64"));
  const {port,db}=fixture(t,{},api);
  assert.deepEqual([port.inspect().exit,port.inspect().memory],[-1,0]);
  assert.equal(existsSync(db),false);
  assert.equal(existsSync(db+".issuer"),false);
 }
 return t.diagnostic("Missing, short and wrong digest all withheld before storage.");
});

test("expiry before the debit is sealed rolls back the reservation",async t=>{
 const api=await timedController();
 const {port,reserve}=fixture(t,{expires:101000},api);
 const first=reserve(1,1);
 assert.equal(first.exit,1);
 assert.equal(port.cancel(first.ticket).exit,1);
 api.testClock.expireOnProof=true;
 const second=reserve(1,1);
 assert.deepEqual([second.exit,second.memory],[-1,0]);
 assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,quarantined:0,issued:1,exit:1});
});

for(const timing of ["locked","committed","acknowledged","settled","none"]){
 test("synthetic dispatch with profile expiry at "+timing,async t=>{
  const api=await timedController(true);
  const {port,reserve}=fixture(t,{expires:101000},api);
  const a=reserve(1,1);
  assert.equal(a.exit,1);
  api.testClock.when=timing;
  const result=port.run(a.ticket,"fixture",freshGrant);
  const launched=["acknowledged","settled","none"].includes(timing);
  assert.equal(api.testClock.calls,Number(launched));
  const snapshot=port.inspect();
  if(timing==="none"){
   assert.deepEqual([result.exit,result.cleanup,snapshot.used,snapshot.quarantined],[1,"RELEASED",0,0]);
   return assert.equal(port.cancel(a.ticket).exit,-1);
  }
  assert.deepEqual([result.exit,result.memory,snapshot.used],[-1,0,page]);
  if(timing==="locked"){
   assert.equal(snapshot.quarantined,0);
   return assert.equal(port.cancel(a.ticket).exit,1);
  }
  assert.deepEqual([result.cleanup,snapshot.quarantined],["QUARANTINED",1]);
  assert.equal(port.cancel(a.ticket).exit,-1);
  return assert.equal(reserve(1,1).exit,-1);
 });
}
for(const [name,wall,tick] of [
 ["deadline then rollback",101000,1080000000n],
 ["time moving backwards inside the window",100049,1080000000n],
 ["frozen wall at elapsed deadline",100050,2000000000n],
 ["monotonic regression below a millisecond",100051,1049999999n],
 ["malformed clock reading",100050.25,1080000000n],
 ["elapsed duration outside Int32",100051,4294967296000000n]
]){
 test("profile withholds after "+name,async t=>{
  const api=await timedController();
  const {port,reserve}=fixture(t,{expires:101000},api);
  const clock=api.testClock;
  clock.wall=100050;
  clock.tick=1050000000n;
  const admitted=reserve(1,1);
  assert.equal(admitted.exit,1);
  assert.equal(port.cancel(admitted.ticket).exit,1);
  clock.wall=wall;
  clock.tick=tick;
  const first=reserve(1,1);
  clock.wall=100090;
  clock.tick=1090000000n;
  const retry=reserve(1,1);
  assert.deepEqual([first.exit,first.memory,retry.exit,retry.memory],[-1,0,-1,0]);
  assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,quarantined:0,issued:1,exit:1});
 });
}

test("last live instant admits, expiry cannot dispatch or double refund",async t=>{
 const api=await timedController();
 const {port,reserve}=fixture(t,{expires:101000},api);
 api.testClock.tick=1999999999n;
 api.testClock.wall=100999;
 const a=reserve(1,1);
 assert.equal(a.exit,1);
 api.testClock.tick=2000000000n;
 const result=port.run(a.ticket,"fixture",freshGrant);
 assert.deepEqual([result.exit,result.memory,result.reason],[-1,0,"UNVERIFIED"]);
 assert.equal(port.inspect().used,page);
 assert.equal(port.cancel(a.ticket).exit,1);
 assert.equal(port.cancel(a.ticket).exit,-1);
 assert.equal(port.inspect().used,0);
});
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

test("production withholds dispatch even with an asserted worker path",t=>{
 const {port,reserve}=fixture(t);
 const a=reserve(1,8193);
 assert.equal(a.exit,1);
 const before=port.inspect();
 const untrustedPath=new Proxy({},{
  get(){throw Error("worker path must not be inspected");},
  getPrototypeOf(){throw Error("worker path must not be inspected");}
 });
 for(const path of ["worker",untrustedPath]){
  assert.deepEqual(port.run(a.ticket,path,freshGrant),{exit:-1,memory:0,reason:"PLATFORM",cleanup:"PENDING"});
  assert.deepEqual(port.inspect(),before);
 }
 assert.equal(port.inspect().used,12288);
 assert.equal(port.cancel(a.ticket).exit,1);
});

// Preserve the model's repeated endpoints. A genuine ledger can only hold
// whole pages in occupied slots. Never write invented values to protected rows.
function seedGroup(t,cap,held,active){
 const account=fixture(t,{cap});
 const tickets=[];
 for(let id=1;id<=active;id++){
  const charge=id===active?held-(active-1)*page:page;
  const seed=account.reserve(id,charge);
  assert.equal(seed.exit,1);
  assert.equal(seed.charge,charge);
  tickets.push(seed.ticket);
 }
 const unavailable=fixture(t,{cap,measured:0},real,account.db,1);
 assert.equal(unavailable.port.inspect().exit,-1);
 const snapshot=issued=>({epoch:1,used:held,active,issued,quarantined:0,exit:1});
 let issued=active,attempt=3;
 assert.deepEqual(account.port.inspect(),snapshot(issued));
 function replay(bytes,known,cost,expected){
  // Check a missing profile and missing request evidence separately.
  // The failed profile cannot bind a journal. Use a fresh owner each time.
  if(known===0){
   const blocked=unavailable.reserve(attempt++,bytes);
   assert.equal(blocked.exit,-1);
   assert.equal(blocked.memory,0);
   assert.equal(Object.hasOwn(blocked,"ticket"),false);
   assert.deepEqual(account.port.inspect(),snapshot(issued));
  }
  const request=account.reserve(3,bytes,{evidence:known});
  // A known denial by the independent measured budget dominates UNKNOWN.
  const over=held+cost>cap||active>=2;
  assert.equal(request.memory,over?-1:expected);
  assert.equal(request.exit,expected===1?1:-1);
  if(expected!==1){
   assert.equal(Object.hasOwn(request,"ticket"),false);
   assert.deepEqual(account.port.inspect(),snapshot(issued));
   return request.memory;
  }
  issued++;
  assert.equal(request.charge,cost);
  assert.deepEqual(account.port.inspect(),{...snapshot(issued),used:held+cost,active:active+1});
  assert.equal(account.port.cancel(request.ticket).exit,1);
  assert.equal(account.port.cancel(request.ticket).exit,-1);
  assert.deepEqual(account.port.inspect(),snapshot(issued));
  return request.memory;
 }
 function release(){
  for(const ticket of tickets)assert.equal(account.port.cancel(ticket).exit,1);
  assert.deepEqual(account.port.inspect(),{...snapshot(issued),used:0,active:0});
  return tickets.length;
 }
 return {replay,release};
}

test("RD-1673 integrated grid through linked owner, real reservations and refused caller totals",t=>{
 const bytes=readFileSync(new URL("../../wasm/owner_policy.wasm",import.meta.url));
 const policy=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const base=Object.fromEntries(keys.map((k,i)=>[k,good[i]]));
 const caller=fixture(t);
 const counts={linked:0,linkedAllows:0,forgedRefused:0,groups:0,allow:0,deny:0,unknown:0,missingProfile:0,unreachable:0};
 for(const cap of [page,3*page,full])for(const held of [0,page,cap-page,cap,cap+page])
 for(const active of [0,1,2,3]){
  const reachable=active===0?held===0:active<=2&&held>=active*page&&held<=cap;
  const group=reachable?seedGroup(t,cap,held,active):false;
  for(const n of [1,page-1,page,page+1,8193,full-1,full,full+1])for(const known of [0,1]){
   const cost=Number((BigInt(n)+4095n)/4096n*4096n);
   const capacity=held+cost<=cap&&active<2?1:-1;
   const expected=known===1?capacity:0;
   const totals={used:held,ceiling:cap,active,chunks:2,evidence:known};
   const inputs={...base,...totals,chunk:cost};
   const result=policy.ownerAdmissionK3(...keys.map(k=>inputs[k]));
   assert.equal(result,expected);
   counts.linked++;
   counts.linkedAllows+=Number(result===1);
   const forged=caller.reserve(1,n,totals);
   assert.equal(forged.exit,-1);
   assert.equal(Object.hasOwn(forged,"ticket"),false);
   counts.forgedRefused++;
   if(group===false){
    counts.unreachable++;
    continue;
   }
   const memory=group.replay(n,known,cost,expected);
   counts.allow+=Number(memory===1);
   counts.deny+=Number(memory===-1);
   counts.unknown+=Number(memory===0);
   counts.missingProfile+=Number(known===0);
  }
  if(group===false)continue;
  assert.equal(group.release(),active);
  counts.groups++;
 }
 assert.deepEqual(caller.port.inspect(),{epoch:1,used:0,active:0,issued:0,quarantined:0,exit:1});
 const live=caller.reserve(1,page);
 assert.equal(live.exit,1);
 assert.equal(caller.port.cancel(live.ticket).exit,1);
 assert.deepEqual(counts,{linked:960,linkedAllows:66,forgedRefused:960,groups:16,
  allow:33,deny:190,unknown:33,missingProfile:128,unreachable:704});
 t.diagnostic(JSON.stringify({...counts,badAllows:0,traps:0}));
 return;
});

test("M03 expiry while a comparison is pending cannot attest the previous observation",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:101000},api);
 const {ticket}=reserve(1,1);
 const read=api.beginReservationReview(port,ticket);
 assert.equal(read.exit,1);
 api.testClock.tick=2000000000n;
 assert.deepEqual(api.finishReservationReview(port,ticket,read),{exit:-1,memory:0});
 assert.equal(port.inspect().used,page);
 assert.equal(port.cancel(ticket).exit,1);
 assert.equal(api.testClock.calls,0);
 return;
});

test("M03 simulated worker settlement consumes the pending identity during comparison",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:101000},api);
 const {ticket}=reserve(1,1);
 const read=api.beginReservationReview(port,ticket);
 assert.equal(read.exit,1);
 assert.equal(port.run(ticket,"fixture",freshGrant).exit,1);
 assert.deepEqual(api.finishReservationReview(port,ticket,read),{exit:-1,memory:-1});
 assert.equal(port.inspect().used,0);
 assert.equal(port.cancel(ticket).exit,-1);
 assert.equal(api.testClock.calls,1);
 return;
});

test("M05 the end of a request window cannot prevent surrender of a pending charge",async t=>{
 const api=await timedController(true);
 const {port,reserve}=fixture(t,{expires:101000},api);
 const {ticket}=reserve(1,1);
 api.testClock.tick=2000000000n;
 const result=api.reportUnresolvedCopy(port,ticket,0);
 assert.deepEqual(result,{exit:-1,memory:0,reason:"CUSTODY",cleanup:"QUARANTINED"});
 assert.equal(port.inspect().quarantined,1);
 assert.equal(port.cancel(ticket).exit,-1);
 assert.equal(port.run(ticket,"fixture",freshGrant).exit,-1);
 assert.equal(api.testClock.calls,0);
 return;
});

test("M05 detects altered residue, erase, quarantine, consumption and recovery decisions",async t=>{
 const variants=[
  ["residue","life.k3LifeM07Stuck(residualBytes,1)","life.k3LifeM07Stuck(0,1)",1],
  ["erase","life.k3LifeM14Erase(0,0)","life.k3LifeM14Erase(1,1)",0],
  ["missing","life.k3LifeM07Stuck(0,0)","life.k3LifeM07Stuck(1,1)",-1],
  ["state",'quarantine(id,1,"CUSTODY",custody)','quarantine(id,2,"CUSTODY",custody)',1],
  ["charge","transition(id,state,4,0)","transition(id,state,5,0)",1],
  ["consumption","tickets.delete(ticket);\n  const life=ownerPolicy.gate;","const life=ownerPolicy.gate;",1],
  ["restart","UPDATE charges SET state=4 WHERE state IN (1,2,3)","UPDATE charges SET state=5 WHERE state IN (1,2,3,4)",1]
 ];
 for(const [name,from,to,count] of variants){
  const api=await changedLedger(from,to);
  const {port,reserve,db}=fixture(t,{},api);
  const {ticket}=reserve(1,1);
  assert.equal(ticket.exit,1);
  const result=api.reportUnresolvedCopy(port,ticket,count);
  const repeat=api.reportUnresolvedCopy(port,ticket,1);
  const observed=port.inspect();
  const next=fixture(t,{},api,db,1).port.inspect();
  const expected=count===1?-1:0;
  const conforming=result.exit===-1&&result.memory===expected&&result.cleanup==="QUARANTINED"&&
   repeat.reason==="UNVERIFIED"&&observed.quarantined===1&&observed.used===page&&
   next.quarantined===1&&next.used===page;
  assert.equal(conforming,false,name);
  continue;
 }
 return t.diagnostic(JSON.stringify({caught:variants.length,controls:variants.map(x=>x[0])}));
});

test("M08 a full retained history denies despite free pages, slots and fresh handles",async t=>{
 // Lower the proof limit in a private copy. Keep the SQL insertion guard at
 // 4096. An omitted check would reach the later proof write and roll back.
 const api=await changedLedger("const MAX=4096;","const MAX=2;");
 const {reserve,port,db}=fixture(t,{},api);
 for(const i of [1,2]){
  const next=reserve(1,1,{retainedHandles:0,maxHandles:2147483647,consumedCount:0});
  assert.equal(next.exit,1);
  assert.equal(port.cancel(next.ticket).exit,1);
  assert.deepEqual(port.inspect(),{epoch:1,used:0,active:0,issued:i,quarantined:0,exit:1});
  continue;
 }
 const fullHistory=(request,view,epoch)=>{
  const denied=request(1,1,{retainedHandles:0,maxHandles:2147483647,consumedCount:0});
  assert.deepEqual([denied.memory,denied.exit,denied.reason],[-1,-1,"WITHHELD"]);
  assert.equal(Object.hasOwn(denied,"ticket"),false);
  return assert.deepEqual(view.inspect(),{epoch,used:0,active:0,issued:2,quarantined:0,exit:1});
 };
 fullHistory(reserve,port,1);
 const after=fixture(t,{},api,db,1);
 return fullHistory(after.reserve,after.port,2);
});

test("M08 unverified history withholds, preserving a known denial",async t=>{
 for(const observation of ["{}","false","{issued:-1}","{issued:0.5}","{issued:4097}",
    "{issued:4294967296}","{issued:-0}","{issued:1}"]){
  const api=await changedLedger("history.get()",observation);
  const {reserve,port}=fixture(t,{},api);
  const missing=reserve(1,1);
  assert.deepEqual([missing.memory,missing.exit,missing.reason],[0,-1,"WITHHELD"],observation);
  assert.equal(Object.hasOwn(missing,"ticket"),false);
  assert.equal(reserve(1,1,{leases:1}).memory,-1);
  assert.equal(reserve(1,1,{retainedBytes:3,maxBytes:2}).memory,-1);
  assert.equal(port.inspect().issued,0);
  continue;
 }
 // The snapshot was earlier. A newly full history still proves refusal.
 const fullApi=await changedLedger("history.get()","{issued:4096}");
 const {reserve,port}=fixture(t,{},fullApi);
 const denied=reserve(1,1);
 assert.deepEqual([denied.memory,denied.exit,denied.reason],[-1,-1,"WITHHELD"]);
 return assert.equal(port.inspect().issued,0);
});

test("M08 detects changes to the retained handle budget in isolated controllers",async t=>{
 const variants=[
  ["omit prospective ticket","quote.used,row.issued+1,cap,MAX,1","quote.used,row.issued,cap,MAX,1"],
  ["trust declared handles","historyEvidence(s)","ownerPolicy.gate.k3LifeM08Retention(0,o.retainedHandles,cap,MAX,1)"],
  ["ignore cancellation history","AS issued FROM main.charges\");","AS issued FROM main.charges WHERE state<>5\");"],
  ["replace intersection with union","k3LifeAnd(checked,historyEvidence(s))","k3LifeOr(checked,historyEvidence(s))"],
  ["reverse lock check","if(db.isTransaction!==true)return 0;\n  const row=history","if(db.isTransaction===true)return 0;\n  const row=history"],
  ["early exhaustion","quote.used,row.issued+1,cap,MAX,1","quote.used,row.issued+1,cap,MAX-1,1"]
 ];
 for(const [name,from,to] of variants){
  const api=await changedLedger(from,to,2);
  const {reserve,port}=fixture(t,{},api);
  const seen=[];
  for(const i of [1,2,3]){
   const r=reserve(1,1,{retainedHandles:0});
   seen.push([r.memory,r.exit,r.reason]);
   if(r.exit!==1)break;
   assert.equal(port.cancel(r.ticket).exit,1);
   continue;
  }
  const accepted=[1,1,"RESERVED"],conflict=[-1,-1,"CONFLICT"],unknown=[0,-1,"WITHHELD"];
  const expected={
   "omit prospective ticket":[accepted,accepted,conflict],
   "trust declared handles":[accepted,accepted,conflict],
   "ignore cancellation history":[accepted,unknown],
   "replace intersection with union":[accepted,accepted,conflict],
   "reverse lock check":[unknown],
   "early exhaustion":[accepted,[-1,-1,"WITHHELD"]]
  };
  assert.deepEqual(seen,expected[name],name);
  assert.equal(port.inspect().issued,seen.length-1);
  assert.equal(port.inspect().used,0);
  continue;
 }
 return t.diagnostic(JSON.stringify({caught:variants.length,controls:variants.map(x=>x[0])}));
});

test("ownerDebitK3 admits only with explicit disjointness evidence",async()=>{
 const bytes=await buildBudget();
 assert.deepEqual(bytes,readFileSync(new URL("../../wasm/owner_budget.wasm",import.meta.url)));
 const g=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 // Proved disjointness with complete evidence admits a debit that fits.
 assert.equal(g.ownerDebitK3(1,page,0,full,0,2,1,1),1);
 assert.equal(g.ownerDebitK3(1,page,0,full,0,2,1),0,"a missing disjointness argument is UNKNOWN");
 // Completeness evidence alone cannot stand in for disjointness.
 for(const unproved of [0,2,-2,-128,2147483647,-2147483648]){
  assert.equal(g.ownerDebitK3(1,page,0,full,0,2,1,unproved),0,String(unproved));
 }
 // Proved overlap, such as duplicate charge-row identities, is DENY.
 assert.equal(g.ownerDebitK3(1,page,0,full,0,2,1,-1),-1);
 // Disjointness never upgrades a refused or unknown chunk guard.
 assert.equal(g.ownerDebitK3(1,page,0,full,2,2,1,1),-1);
 assert.equal(g.ownerDebitK3(1,page,0,full,0,2,0,1),0);
 assert.equal(g.ownerDebitK3(1,page,0,full,0,2,-1,1),0);
 assert.equal(g.ownerDebitK3(1,page,full,full,0,2,1,1),-1);
 // Host: duplicate charge-row identities map to DENY and a failed observation to UNKNOWN.
 const host=readFileSync(new URL("../../host/owner.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n");
 assert.ok(host.includes("if(row.identities<row.rows)return -1;"));
 assert.ok(host.includes("if(!observed.ok)return 0;"));
 assert.ok(host.includes("gate.ownerDebitK3(o.bytes,page,s.used,cap,s.active,slots,measured,disjoint)"));
 assert.ok(!host.includes("ownerDebitK3(o.bytes,page,s.used,cap,s.active,slots,measured)"));
});
