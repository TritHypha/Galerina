import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as slide from "../../../../../SLIDE/src/k3-wire.mjs";
import {scalarK3WireOp} from "../../../../../SLIDE/src/k3-bitplane-consumer.mjs";
import {checkLinearRange} from "../../../../../SLIDE/src/linear-memory-bounds.mjs";
import {convertSlideInteger} from "../../../../../SLIDE/src/int-width-boundary.mjs";
import {encodeWorkloadResourceCeiling,decodeWorkloadResourceCeiling} from "../../../../../lyth-weaver/tools/admission/manifests.ts";
import * as lyth from "../../../../../lyth-weaver/tools/weaver-lab/k3.ts";
import * as planes from "../../../../../lyth-weaver/tools/weaver-lab/k3-vector.ts";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";

// Explicit cross-check requiring the sibling repositories. No authority is
// transferred. Wire UNKNOWN is -128; the Fungi internal representation is 0.
const source=readFileSync(new URL("../../core/memory-lifecycle/src/memory_lifecycle.fungi",import.meta.url),"utf8");
const {exports:fungi}=await compile(source,"memory_lifecycle.fungi");
const requestSource=readFileSync(new URL("../../core/memory-envelope/src/request-memory.fungi",import.meta.url),"utf8");
const {exports:request}=await compile(requestSource,"request-memory.fungi");
const rangeSource=readFileSync(new URL("../../core/memory-envelope/src/linear-range-words64.fungi",import.meta.url),"utf8");
const {exports:wideRange}=await compile(rangeSource,"linear-range-words64.fungi");
const lane=n=>[n>>32n,n&0xffffffffn];
function checkedWideRange(bits,start,length,capacity){
 const [sh,sl]=lane(start),[lh,ll]=lane(length),[mh,ml]=lane(capacity);
 return wideRange.linearRangeWords64(bits,sh,sl,lh,ll,mh,ml,0);
}
const internal=v=>v===-128?0:v;
const wire=v=>v===0?-128:v;
const canonical=[-128,-1,1];

test("signed store boundaries agree with SLIDE checked narrowing",async()=>{
 const text=readFileSync(new URL("../../core/k3-widths/src/checked-signed.fungi",import.meta.url),"utf8");
 const {exports:width}=await compile(text,"checked-signed.fungi");
 const ranges=new Map([[8,[-128,127]],[16,[-32768,32767]],[32,[-2147483648,2147483647]]]);
 const values=[-2147483648,-32769,-32768,-129,-128,-127,-1,0,1,127,128,32767,32768,2147483647];
 let cases=0;
 // Int64 is supported by SLIDE but outside this signed carrier profile.
 for(const source of [8,16,32])for(const destination of [8,16,32,24])for(const value of values){
  const [low,high]=ranges.get(destination)??ranges.get(32);
  const slide=convertSlideInteger(value,`Int${source}`,`Int${destination}`);
  const expected=slide.wire===128?-128:slide.wire===255?-1:slide.wire===1?1:0;
  assert.equal(width[`widthStore${source}`](value,destination,low,high,1),expected,
   `${source} to ${destination}, ${value}`);
  cases++;
 }
 assert.equal(cases,168);
 // A wider SLIDE destination cannot be silently treated as supported here.
 assert.equal(convertSlideInteger(1,"Int8","Int64").wire,1);
 assert.equal(width.widthStore8(1,64,-2147483648,2147483647,1),-128);
});

test("gated derived operators agree with SLIDE and Lyth on the same trits",()=>{
 const bytes=readFileSync(new URL("../../core/k3-derived-ops/wasm/gated-derived.wasm",import.meta.url));
 const fixture=JSON.parse(readFileSync(new URL("../../core/k3-derived-ops/verification/derived-cases-v1.json",import.meta.url),"utf8"));
 assert.equal(fixture.schema,"galerina.derived-k3-verification.v1");
 const gate=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const left=[],right=[];
 for(const a of canonical)for(const b of canonical){left.push(a);right.push(b);}
 const unpack=value=>{
  const decoded=planes.unpackK3FromBitplanes(value);
  assert.equal(decoded.outcome,"OK");
  return Array.from(decoded.value);
 };
 const pack=values=>{
  const result=planes.packK3ToBitplanes(Int8Array.from(values));
  assert.equal(result.outcome,"OK");
  return result.value;
 };
 const a=pack(left),b=pack(right);
 const meet=(x,y)=>{const r=planes.k3BitplaneMeet(x,y);assert.equal(r.outcome,"OK");return r.value;};
 const join=(x,y)=>{const r=planes.k3BitplaneJoin(x,y);assert.equal(r.outcome,"OK");return r.value;};
 const neg=x=>{const r=planes.k3BitplaneNegate(x);assert.equal(r.outcome,"OK");return r.value;};
 const implies=(x,y)=>join(neg(x),y);
 const vectors=[unpack(meet(join(a,b),neg(meet(a,b)))),
  unpack(meet(implies(a,b),implies(b,a))),unpack(implies(a,b))];
 for(let i=0;i<left.length;i++){
  const x=left[i],y=right[i];
  const equiv=scalarK3WireOp("EQUIV",x,y), implication=scalarK3WireOp("IMPLIES",x,y);
  const xor=scalarK3WireOp("NEGATE",equiv);
  for(const [index,expected] of [xor,equiv,implication].entries()){
   assert.equal(vectors[index][i],expected);
   for(const complete of [0,1]){
    let admitted=expected;
    if(complete===0&&admitted===1)admitted=-128;
    if(index===2&&(x===-128||y===-128)&&admitted!==-1)admitted=-128;
    const fn=[gate.k3XorRequiringEvidence,gate.k3XnorRequiringEvidence,gate.k3ImpliesRequiringEvidence][index];
    assert.equal(wire(fn(internal(x),internal(y),complete)),admitted);
    const row=fixture.rows.find(r=>r[0]===x&&r[1]===y&&r[2]===complete);
    assert.ok(row);
    assert.equal(admitted,row[3+index]);
   }
  }
 }
});

test("all 256 wire bytes agree on canonical admission across repositories",()=>{
 let admitted=0;
 for(let byte=0;byte<256;byte++){
  const s=slide.decodeK3Byte(byte);
  const l=lyth.decodeK3Byte(byte);
  const expected=byte===1?1:byte===255?-1:byte===128?-128:0;
  assert.equal(s.ok,expected!==0,`SLIDE byte ${byte}`);
  assert.equal(l.outcome,expected!==0?"K3":"REFUSED",`Lyth byte ${byte}`);
  if(expected!==0){
   assert.equal(s.trit,expected);
   assert.equal(l.value,expected);
   assert.equal(lyth.encodeK3Byte(l.value),byte);
   assert.equal(slide.encodeK3Wire(s.trit),expected);
   assert.equal(fungi.k3LifeDomainOk(internal(expected)),1);
   admitted++;
  }
 }
 assert.equal(admitted,3);
});

test("Galerina K3 and SLIDE wire operations agree with Lyth bitplanes",()=>{
 const left=[],right=[];
 for(const a of canonical)for(const b of canonical){
  left.push(a);right.push(b);
 }
 // Cross byte boundaries and exercise an incomplete final bitplane byte.
 const pack=values=>{
  const r=planes.packK3ToBitplanes(Int8Array.from(values));
  assert.equal(r.outcome,"OK"); return r.value;
 };
 const unpack=r=>{
  assert.equal(r.outcome,"OK");
  const u=planes.unpackK3FromBitplanes(r.value);
  assert.equal(u.outcome,"OK"); return Array.from(u.value);
 };
 const a=pack(left),b=pack(right);
 const meet=unpack(planes.k3BitplaneMeet(a,b));
 const join=unpack(planes.k3BitplaneJoin(a,b));
 for(let i=0;i<left.length;i++){
  const x=left[i],y=right[i];
  const and=wire(fungi.k3LifeAnd(internal(x),internal(y)));
  const or=wire(fungi.k3LifeOr(internal(x),internal(y)));
  assert.equal(slide.k3WireAnd(x,y),and);
  assert.equal(slide.k3WireOr(x,y),or);
  assert.equal(meet[i],and);
  assert.equal(join[i],or);
 }
 assert.equal(planes.packK3ToBitplanes(Int8Array.from([0])).outcome,"REFUSED");
 assert.equal(lyth.isK3(0),false);
 assert.equal(slide.k3WireGate(-128),-1);
});

test("shared signed-Int32 page ranges agree with SLIDE linear memory",()=>{
 const bytes=readFileSync(new URL("../wasm/owner_policy.wasm",import.meta.url));
 const policy=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 let count=0;
 for(const limit of [0,65536,131072,2147418112])
 for(const index of [0,1,65535,65536,131072,2147418112,2147483647])
 for(const length of [0,1,2,65536,2147483647]){
  const s=checkLinearRange({indexType:"i32",start:BigInt(index),length:BigInt(length),memoryBytes:BigInt(limit)});
  const g=policy.ownerPageBoundsK3(index,length,limit);
  assert.equal(g,s.verdict,`range ${index}, ${length}, ${limit}`);
  count++;
 }
 assert.equal(count,140);
});

test("three-way operation comparison detects a weakened Fungi conjunction",async()=>{
 const before="if a == -1 { return -1 }";
 assert.equal(source.split(before).length>1,true);
 // Modify only an in-memory test copy of the first conjunction guard.
 const {exports:mutant}=await compile(source.replace(before,"if a == -1 { return 1 }"),"mutant-lifecycle.fungi");
 const expected=slide.k3WireAnd(-1,1);
 assert.notEqual(wire(mutant.k3LifeAnd(-1,1)),expected);
 assert.equal(wire(fungi.k3LifeAnd(-1,1)),expected);
});

test("a canonical Lyth byte ceiling bounds disjoint ranges in Galerina and SLIDE",()=>{
 let checked=0,allowed=0,denied=0;
 const sizes=[0,1,4096,65536];
 for(const ceiling of [65536,131072,1048576]){
  const encoded=encodeWorkloadResourceCeiling({resources:[
   {resourceKind:"bytes",ceiling},{resourceKind:"steps",ceiling:8},
  ]});
  assert.equal(encoded.outcome,"OK");
  const decoded=decodeWorkloadResourceCeiling(encoded.bytes);
  assert.equal(decoded.outcome,"OK");
  assert.equal(decoded.digest,encoded.digest);
  const bytes=decoded.value.resources.find(row=>row.resourceKind==="bytes").ceiling;
  assert.equal(bytes,ceiling);
  for(const retained of sizes)for(const snapshots of sizes)for(const proofs of sizes)
  for(const workers of sizes)for(const results of sizes){
   const length=snapshots+proofs+workers+results;
   const slide=checkLinearRange({indexType:"i32",start:BigInt(retained),
    length:BigInt(length),memoryBytes:BigInt(bytes)});
   const actual=request.requestMemoryK3(bytes,retained,snapshots,proofs,workers,results,1,1);
   const expected=BigInt(retained)+BigInt(length)<=BigInt(bytes)?1:-1;
   assert.equal(slide.verdict,expected);
   assert.equal(actual,expected);
   checked++;
   if(expected===1)allowed++;
   if(expected===-1)denied++;
  }
 }
 assert.equal(checked,3072);
 assert.ok(allowed>0&&denied>0);
});

test("changed or invalid resource ceilings cannot stand in for the bound request",()=>{
 const manifest=ceiling=>encodeWorkloadResourceCeiling({resources:[
  {resourceKind:"bytes",ceiling},{resourceKind:"steps",ceiling:8},
 ]});
 const original=manifest(65536);
 const changed=manifest(131072);
 assert.equal(original.outcome,"OK");
 assert.equal(changed.outcome,"OK");
 assert.notEqual(original.digest,changed.digest);
 const decoded=decodeWorkloadResourceCeiling(changed.bytes);
 assert.equal(decoded.outcome,"OK");
 // A valid encoding is insufficient when its identity differs from the request.
 assert.equal(decoded.digest===original.digest,false);
 for(const ceiling of [0,-1,1048577,1.5,"65536"]){
  assert.equal(manifest(ceiling).outcome,"REFUSED");
 }
 const duplicate=encodeWorkloadResourceCeiling({resources:[
  {resourceKind:"bytes",ceiling:65536},{resourceKind:"bytes",ceiling:131072},
 ]});
 assert.equal(duplicate.outcome,"REFUSED");
 assert.equal(request.requestMemoryK3(65536,65536,1,0,0,0,1,1),-1);
 assert.equal(checkLinearRange({indexType:"i32",start:65536n,length:1n,memoryBytes:65536n}).verdict,-1);
});

test("Lyth ceilings and SLIDE ranges agree with the linked owner payload debit",async ()=>{
 const {buildBudget}=await import("../wasm/budget.mjs");
 const compiled=await buildBudget();
 const stored=readFileSync(new URL("../wasm/owner_budget.wasm",import.meta.url));
 assert.deepEqual(compiled,stored);
 const owner=new WebAssembly.Instance(new WebAssembly.Module(stored)).exports;
 let cases=0,allowed=0,refused=0;
 for(const ceiling of [65536,131072,1048576]){
  const encoded=encodeWorkloadResourceCeiling({resources:[
   {resourceKind:"bytes",ceiling},{resourceKind:"steps",ceiling:8},
  ]});
  assert.equal(encoded.outcome,"OK");
  const decoded=decodeWorkloadResourceCeiling(encoded.bytes);
  assert.equal(decoded.outcome,"OK");
  assert.equal(decoded.digest,encoded.digest);
  const cap=decoded.value.resources.find(row=>row.resourceKind==="bytes").ceiling;
  for(const used of [0,4096,cap-4096,cap,cap+4096])
  for(const bytes of [1,4095,4096,4097,cap-1,cap,cap+1])
  for(const active of [0,1,2,3]){
   const charge=owner.ownerPageCharge(bytes,4096);
   const exact=Number((BigInt(bytes)+4095n)/4096n*4096n);
   assert.equal(charge,exact);
   const range=checkLinearRange({indexType:"i32",start:BigInt(used),
    length:BigInt(charge),memoryBytes:BigInt(cap)});
   assert.equal(checkedWideRange(32,BigInt(used),BigInt(charge),BigInt(cap)),range.verdict);
   const expected=range.verdict===1&&active<2?1:-1;
   const verdict=owner.ownerDebitK3(bytes,4096,used,cap,active,2,1,1);
   assert.equal(verdict,expected,JSON.stringify({cap,used,bytes,active}));
   assert.equal(owner.ownerDebitK3(bytes,4096,used,cap,active,2,0,1),0);
   cases++;
   if(verdict===1)allowed++;
   if(verdict===-1)refused++;
  }
 }
 assert.equal(cases,420);
 assert.ok(allowed>0&&refused>0);
});
test("a decoded ceiling bounds real local ledger reservations and cancellation",async t=>{
 const {mkdtempSync}=await import("node:fs");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {createAccessPort,createOwner}=await import("../host/owner.mjs");
 const encoded=encodeWorkloadResourceCeiling({resources:[
  {resourceKind:"bytes",ceiling:65536},{resourceKind:"steps",ceiling:8},
 ]});
 assert.equal(encoded.outcome,"OK");
 const decoded=decodeWorkloadResourceCeiling(encoded.bytes);
 assert.equal(decoded.outcome,"OK");
 const cap=decoded.value.resources.find(row=>row.resourceKind==="bytes").ceiling;
 const dir=mkdtempSync(join(tmpdir(),"cross-ledger-"));
 const port=createAccessPort(join(dir,"ledger"),{
  page:4096,cap,applicable:cap,outside:0,slots:2,measured:1,expires:Date.now()+30000,
 },0);
 const first=createOwner(join(dir,"first"),1,1,1,port);
 const second=createOwner(join(dir,"second"),1,2,1,port);
 t.after(()=>{first.close();second.close();return port.close();});
 // Synthetic complete observations. No physical allocation is made.
 const facts={
  classToken:1,consumed:0,childMem:16,parentMem:16,fuel:12,parentFuel:12,
  steps:2,parentSteps:2,cancel:0,worker:0,cleanupDone:1,wipeTick:1,
  releaseTick:2,tracked:1,amount:cap,maxCopy:cap,stuckBytes:0,retainedBytes:1,
  retainedHandles:1,maxBytes:2,maxHandles:2,leases:0,nowTick:1,deadline:2,
  restart:1,resetRef:0,eraseProven:1,aliasExpired:0,consumedCount:1,consumedLimit:1,
  quarantineBytes:1,quarantineLimit:1,pureToken:1,clockClass:-1,declared:1,hi:0,
  lo:1,sign:1,index:2,length:2,limit:4,cli:1,op:0,reply:1,evidence:1,
 };
 const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};
 const h=first.handle(),other=second.handle();
 const range=(used,length)=>checkLinearRange({indexType:"i32",start:BigInt(used),
  length:BigInt(length),memoryBytes:BigInt(cap)}).verdict;
 assert.equal(range(0,cap),1);
 const issued=port.decide(first,{...facts,...h,bytes:cap},{...acl,...h});
 assert.equal(issued.exit,1);
 assert.equal(port.inspect().used,cap);
 assert.equal(range(cap,4096),-1);
 const denied=port.decide(second,{...facts,...other,bytes:1,amount:1},{...acl,...other});
 assert.equal(denied.exit,-1);
 assert.equal(port.inspect().used,cap);
 assert.equal(port.cancel(issued.ticket).exit,1);
 assert.equal(port.inspect().used,0);
 assert.equal(range(0,4096),1);
 return assert.equal(port.cancel(issued.ticket).exit,-1);
});
test("SLIDE reference lifecycle stays logical under a decoded resource ceiling",async ()=>{
 const {prepareV2DExecution,executePreparedV2DWithLifecycle}=await import("../../../../../SLIDE/src/v2d-prepared-executor.mjs");
 const fixture=readFileSync(new URL("../../../../../SLIDE/fixtures/v2d-memory.cbor.hex",import.meta.url),"utf8");
 const bytes=Uint8Array.from(Buffer.from(fixture.trim(),"hex"));
 const encoded=encodeWorkloadResourceCeiling({resources:[
  {resourceKind:"bytes",ceiling:65536},{resourceKind:"steps",ceiling:32},
 ]});
 assert.equal(encoded.outcome,"OK");
 const decoded=decodeWorkloadResourceCeiling(encoded.bytes);
 assert.equal(decoded.outcome,"OK");
 const ceiling=Object.fromEntries(decoded.value.resources.map(r=>[r.resourceKind,r.ceiling]));
 const prepared=prepareV2DExecution(bytes);
 assert.equal(prepared.verdict,1);
 const plan=prepared.plan;
 const limits=plan.minimumBudgets;
 assert.ok(limits.memory<=ceiling.bytes&&limits.steps<=ceiling.steps);
 assert.equal(request.requestMemoryK3(ceiling.bytes,0,limits.memory,0,0,0,1,1),1);
 const result=executePreparedV2DWithLifecycle(plan,0,limits);
 assert.equal(result.execution.status,"SUCCEEDED");
 assert.equal(result.lifecycle.status,"CLOSED");
 assert.equal(result.lifecycle.liveSemanticBytesAfterExit,0);
 assert.equal(result.lifecycle.physicalErasureClaim,false);
 assert.equal(result.authorityReleased,false);
 const short=executePreparedV2DWithLifecycle(plan,0,{...limits,memory:limits.memory-1});
 assert.equal(short.execution.status,"REFUSED");
 assert.equal(short.lifecycle.status,"NOT_OPENED");
 assert.equal(short.authorityReleased,false);
});
test("a SLIDE reference run is bounded by a reviewed local reservation",async t=>{
 const {mkdtempSync}=await import("node:fs");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {createAccessPort,createOwner,beginReservationReview,finishReservationReview}=await import("../host/owner.mjs");
 const {prepareV2DExecution,executePreparedV2DWithLifecycle}=await import("../../../../../SLIDE/src/v2d-prepared-executor.mjs");
 const fixture=readFileSync(new URL("../../../../../SLIDE/fixtures/v2d-memory.cbor.hex",import.meta.url),"utf8");
 const prepared=prepareV2DExecution(Uint8Array.from(Buffer.from(fixture.trim(),"hex")));
 assert.equal(prepared.verdict,1);
 const limits=prepared.plan.minimumBudgets;
 const ceiling=encodeWorkloadResourceCeiling({resources:[
  {resourceKind:"bytes",ceiling:65536},{resourceKind:"steps",ceiling:32},
 ]});
 assert.equal(ceiling.outcome,"OK");
 const decoded=decodeWorkloadResourceCeiling(ceiling.bytes);
 assert.equal(decoded.outcome,"OK");
 const caps=Object.fromEntries(decoded.value.resources.map(r=>[r.resourceKind,r.ceiling]));
 assert.ok(limits.memory>0&&limits.memory<=caps.bytes&&limits.steps<=caps.steps);
 const dir=mkdtempSync(join(tmpdir(),"slide-review-"));
 const port=createAccessPort(join(dir,"ledger"),{
  page:4096,cap:caps.bytes,applicable:caps.bytes,outside:0,slots:2,measured:1,expires:Date.now()+30000,
 },0);
 const owner=createOwner(join(dir,"journal"),1,1,1,port);
 t.after(()=>{owner.close();return port.close();});
 const h=owner.handle();
 const facts={
  ...h,classToken:1,consumed:0,childMem:limits.memory,parentMem:limits.memory,
  fuel:limits.steps,parentFuel:limits.steps,steps:limits.steps,parentSteps:limits.steps,
  cancel:0,worker:0,cleanupDone:1,wipeTick:1,releaseTick:2,tracked:1,
  amount:limits.memory,maxCopy:limits.memory,stuckBytes:0,retainedBytes:limits.memory,
  retainedHandles:1,maxBytes:caps.bytes,maxHandles:2,leases:0,nowTick:1,deadline:2,
  restart:1,resetRef:0,eraseProven:1,aliasExpired:0,consumedCount:1,consumedLimit:1,
  quarantineBytes:1,quarantineLimit:1,pureToken:1,clockClass:-1,declared:1,
  hi:0,lo:1,sign:1,index:2,length:2,limit:4,cli:1,op:0,reply:1,evidence:1,bytes:limits.memory,
 };
 const grant={...h,op:0,grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1};
 const reservation=port.decide(owner,facts,grant);
 assert.equal(reservation.exit,1);
 const review=beginReservationReview(port,reservation.ticket);
 assert.equal(review.exit,1);
 assert.equal(review.bytes,limits.memory);
 assert.equal(review.steps,limits.steps);
 assert.equal(review.owner,h.owner);
 assert.equal(review.allocation,h.allocation);
 assert.equal(review.generation,h.generation);
 // This reference executor uses logical budgets only and never receives a production ticket.
 const bounded={...limits,memory:review.bytes,steps:review.steps};
 const result=executePreparedV2DWithLifecycle(prepared.plan,0,bounded);
 assert.equal(result.execution.status,"SUCCEEDED");
 assert.equal(result.lifecycle.physicalErasureClaim,false);
 assert.equal(result.authorityReleased,false);
 assert.equal(finishReservationReview(port,reservation.ticket,{...review}).exit,-1);
 const short=executePreparedV2DWithLifecycle(prepared.plan,0,{...bounded,memory:review.bytes-1});
 assert.equal(short.execution.status,"REFUSED");
 assert.equal(short.lifecycle.status,"NOT_OPENED");
 assert.deepEqual(finishReservationReview(port,reservation.ticket,review),{exit:1,memory:1});
 assert.equal(finishReservationReview(port,reservation.ticket,review).exit,-1);
 assert.equal(port.cancel(reservation.ticket).exit,1);
 assert.equal(port.inspect().used,0);
});
