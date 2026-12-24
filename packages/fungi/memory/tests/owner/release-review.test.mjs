// Diagnostic comparisons only. No provider, payload, recipient or delivery.
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../../core/tensor-plugin/wasm/build.mjs";
import {link} from "../../wasm/link.mjs";
import {historicalAdmission} from "./historical-policy.mjs";

const read = name => readFileSync(new URL("../../" + name,import.meta.url));
const source = read("src/owner-release-review.fungi").toString("utf8").replaceAll("\r\n","\n");
const original = read("wasm/owner_policy.wasm");
const old = new WebAssembly.Instance(new WebAssembly.Module(original)).exports;
const budget = new WebAssembly.Instance(new WebAssembly.Module(read("wasm/owner_budget.wasm"))).exports;
const candidate = await compile(source,"owner-release-review.fungi");
const policy = candidate.exports;

// Independent expected results. DENY dominates missing or malformed evidence.
function expected(row){
 if(row.includes(-1))return -1;
 if(row.every(x=>x===1))return 1;
 return 0;
}
function rowOf(code,width){
 const row=[];
 for(let i=0;i<width;i+=1){
  row.push(code%3-1);
  code=Math.floor(code/3);
 }
 return row;
}

test("the isolated policy compiles deterministically and leaves the original intact",async()=>{
 const marker="  if evidence < 0 { return 0 }";
 const current=link();
 assert.equal(current.split(marker).length>1,true);
 const start=current.indexOf("pure flow ownerAdmissionK3(");
 const at=current.indexOf(marker,start);
 assert.ok(start>=0&&at>start);
 const historical=current.slice(0,at)+"  if cli == -128 { return 0 }\n  if reply == -128 { return 0 }\n  if restart == -128 { return 0 }\n"+current.slice(at);
// The historical pin covers the admission rewrite only. Restore the generation
// flows exactly as they were pinned, so the later generation-verdict change is
// not mistaken for an admission change and the pin itself stays unchanged.
const pinnedGeneration=[
  "/// A generation transition is data, never an independent grant. Zero means",
  "/// that no next generation can be issued. The owner must bind the result to",
  "/// its successful reservation before publishing the new handle.",
  "pure flow ownerNextGeneration(",
  "  owner: Int, expectedOwner: Int, allocation: Int, expectedAllocation: Int,",
  "  generation: Int, expectedGeneration: Int, evidence: Int,",
  ") -> Int",
  "contract {",
  "  intent { \"Issue the next representable generation only for a matching current identity.\" }",
  "  effects {}",
  "}",
  "{",
  "  let identity = ownerIdentityK3(owner, expectedOwner, allocation, expectedAllocation, generation, expectedGeneration, evidence)",
  "  if identity != 1 { return 0 }",
  "  if generation < 1 { return 0 }",
  "  if generation >= 2147483646 { return 0 }",
  "  return generation + 1",
  "}",
  "/// Bind a reservation to its issuing identity and exact successor.",
  "/// The terminal successor may finish this reservation but cannot issue another.",
  "pure flow ownerLeaseBindingK3(",
  "  issuedOwner: Int, expectedOwner: Int, issuedAllocation: Int, expectedAllocation: Int,",
  "  issuedGeneration: Int, currentGeneration: Int, evidence: Int,",
  ") -> Int",
  "contract {",
  "  intent { \"Bind an outstanding reservation to its owner and the exact successor generation.\" }",
  "  effects {}",
  "}",
  "{",
  "  if issuedGeneration < 1 { return -1 }",
  "  if issuedGeneration >= 2147483646 { return -1 }",
  "  if currentGeneration < 1 { return -1 }",
  "  let identity = ownerIdentityK3(issuedOwner, expectedOwner, issuedAllocation, expectedAllocation, issuedGeneration, issuedGeneration, evidence)",
  "  let successor = k3LifeM06Stale(currentGeneration, issuedGeneration + 1, evidence)",
  "  return k3LifeAnd(identity, successor)",
  "}",
  "",
  "/// Classify a ledger transition. The caller must establish proof independently",
  "/// and compare the stored identity and source state in the same transaction.",
  "/// Quarantine preserves the charge even when the observation is incomplete.",
  "pure flow ownerTransitionK3(from: Int, to: Int, proof: Int) -> Int",
  "contract {",
  "  intent { \"Allow only listed state changes. Release and dispatch require positive proof.\" }",
  "  effects {}",
  "}",
  "{",
  "  if proof < -1 { return 0 }",
  "  if proof > 1 { return 0 }",
  "  if from < 1 { return -1 }",
  "  if from > 5 { return -1 }",
  "  if from == 4 { return -1 }",
  "  if from == 5 { return -1 }",
  "  if to == 4 { return 1 }",
  "  let allowed = (from == 1 && to == 2) || (from == 2 && to == 3) || (from == 1 && to == 5) || (from == 3 && to == 5)",
  "  if !allowed { return -1 }",
  "  if proof == -1 { return -1 }",
  "  if proof == 0 { return 0 }",
  "  return 1",
  "}",
  "",
].join("\n");
const generationStart=historical.indexOf("/// The K3 verdict for a generation transition");
const generationEnd=historical.indexOf("pure flow ownerOpsK3(",generationStart);
assert.ok(generationStart>=0&&generationEnd>generationStart);
const pinnedHistorical=historical.slice(0,generationStart)+pinnedGeneration+historical.slice(generationEnd);
 assert.equal(sha((await compile(historicalAdmission(pinnedHistorical),"historical-owner-policy.fungi")).wasm),"3364d819bfc816cbd309ac26fb112bc811ce044501843d653ea15bc65cca44f7");
 assert.deepEqual((await compile(link(),"owner_policy.fungi")).wasm,original);
 assert.deepEqual((await compile(source,"owner-release-review.fungi")).wasm,candidate.wasm);
 console.log("review wasm",sha(candidate.wasm));
 return;
});

test("RD-1415 compare six release factors including refusal before missing evidence",()=>{
 let changed=0;
 for(let i=0;i<729;i+=1){
  const row=rowOf(i,6);
  const before=old.ownerReleaseK3(...row);
  const after=policy.reviewReleaseK3(...row);
  assert.equal(after,expected(row));
  assert.equal(after===1,before===1);
  if(before!==after){
   assert.deepEqual([before,after],[0,-1]);
   changed+=1;
  }
 }
 console.log("729 review cases, corrected mixed verdicts",changed);
 assert.equal(old.ownerReleaseK3(0,1,-1,1,1,1),0);
 assert.equal(policy.reviewReleaseK3(0,1,-1,1,1,1),-1);
 assert.equal(changed,195);
 return;
});

test("RD-1413 through RD-1415 control all 531441 synthetic combinations",()=>{
 let positives=0;
 for(let i=0;i<531441;i+=1){
  const row=rowOf(i,12);
  const v=policy.reviewOperationK3(...row);
  assert.equal(v,expected(row));
  const exit=policy.reviewEnforcementExit(v);
  if(row.every(x=>x===1)){
   assert.equal(exit,1);
   positives+=1;
  }else{
   assert.equal(exit,-1);
  }
 }
 assert.equal(positives,1);
 for(const bad of [-2147483648,-128,-2,2,2147483647]){
  assert.equal(policy.reviewEnforcementExit(bad),-1);
  for(let slot=0;slot<12;slot+=1){
   const args=Array(12).fill(1);
   args[slot]=bad;
   assert.equal(policy.reviewOperationK3(...args),0);
   args[(slot+1)%12]=-1;
   assert.equal(policy.reviewOperationK3(...args),-1);
  }
 }
 return;
});

test("the last page, failed readback, wrong recipient and uncertain delivery each withhold",()=>{
 const last=budget.ownerDebitK3(1,4096,4096,8192,1,2,1,1);
 const over=budget.ownerDebitK3(4097,4096,4096,8192,1,2,1,1);
 const clean=budget.ownerRefundExit(3,1,0,1,1,1,1);
 const dirty=budget.ownerRefundExit(3,1,0,1,0,1,1);
 assert.deepEqual([last,over,clean,dirty],[1,-1,1,-1]);
 function decide(charge,wipe,recipient,unused){
  const release=policy.reviewReleaseK3(old.commitOwnerK3(1,wipe,1),old.retryOwnerK3(1,1,1),1,1,wipe,1);
  const result=policy.reviewOperationK3(1,1,1,charge,1,1,wipe,release,1,recipient,1,unused);
  return policy.reviewEnforcementExit(result);
 }
 assert.equal(decide(last,clean,1,1),1);
 assert.equal(decide(over,clean,1,1),-1);
 assert.equal(decide(last,dirty,1,1),-1);
 assert.equal(decide(last,clean,-1,1),-1);
 assert.equal(decide(last,clean,1,0),-1);
 assert.equal(decide(last,clean,1,-1),-1);
 return;
});

test("three altered decisions are detected for the intended reason",async()=>{
 const variants=[
  ["if right == -1 { return -1 }","if right == -1 { return 0 }","reviewPairK3",[0,-1],0],
  ["_ => return -1","_ => return 1","reviewEnforcementExit",[0],1],
  ["reviewPairK3(independentV, recipientV)","reviewPairK3(independentV, independentV)","reviewOperationK3",[1,1,1,1,1,1,1,1,1,-1,1,1],1],
 ];
 for(const [find,replacement,fn,args,defect] of variants){
  assert.equal(source.split(find).length,2);
  const mutant=await compile(source.replace(find,replacement),"release-review-mutant.fungi");
  assert.equal(policy[fn](...args),-1);
  assert.equal(mutant.exports[fn](...args),defect);
 }
 return;
});
