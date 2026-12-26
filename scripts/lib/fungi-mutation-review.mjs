// Diagnostic catalogue, synthetic inputs, no authority. Only temporary copies are compiled.
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {observe,observeClaims} from "./fungi-mutation-engine.mjs";
import {sha} from "../../packages/fungi/core/tensor-plugin/wasm/build.mjs";

const core="packages/fungi/core/";
const widths=core+"k3-widths/src/typed-boundary-review.fungi";
const life=core+"memory-lifecycle/src/memory_lifecycle.fungi";
const envelope=core+"memory-envelope/src/memory_envelope.fungi";
const ownerClass="packages/fungi/memory/src/owner-class.fungi";
const example="docs/examples/golden/001-bool-if.fungi";
// Claim, original, one unique edit, function, witness, oracle, expected faulty result.
// A changed hash never earns a detection. A trap or missing witness is unresolved.
const claims=[
 ["compiler-max","packages-ts/galerina-core-compiler/src/self-hosted/i32-max.fungi",
  "return 2147483647","return 2147483646","i32Max",[],2147483647,2147483646],
 ["runtime-fresh","packages-ts/galerina-core-runtime/src/self-hosted/passive-plan-replay-admission.fungi",
  "if fresh == false { return 0 - 1 }","if fresh == false { return 1 }","freshnessVerdict",[0],-1,1],
 ["example-branch",example,"return 333","return 777","boolToInt",[0],333,777],
 ["copy",life,"if copyTracked == 0 { return -1 }","if copyTracked == 0 { return 1 }","k3LifeM05Custody",[0,1,1,1],-1,1],
 ["consumed",life,"if consumedHandles > handleLimit","if consumedHandles >= handleLimit","k3LifeM18Consumed",[1,1,1],1,-1],
 ["quarantine",life,"if quarantineBytes > quarantineLimit","if quarantineBytes >= quarantineLimit","k3LifeM19Quarantine",[1,1,1],1,-1],
 ["cancel",envelope,"if cancelRequested == 1 { return -1 }","if cancelRequested == 1 { return 1 }","k3MemCancel",[1,0],-1,1],
 ["worker",envelope,"if workerActiveOnCancel == 1 { return -1 }","if workerActiveOnCancel == 1 { return 1 }","k3MemCancel",[0,1],-1,1],
 ["range",widths,"if value > high","if value >= high","reviewStore",[10,8,127,8,-128,127,1],1,-1],
 ["type",widths,"20 => return -1","20 => return 1","reviewStore",[20,8,1,8,0,1,1],-1,1],
 ["minimum",widths,"ready, reviewInterval(value, -127","ready, reviewInterval(value, -128","reviewNegate",[10,8,-128,1],-1,1],
 ["dominance",widths,"if b == -1 { return -1 }","if b == -1 { return 0 }","reviewMeet",[0,-1],-1,0],
 ["wire",widths,"if v < -1 { return -1 }","if v < -1 { return 1 }","reviewOne",[1,-128,-1,-1,-1,-1,-1],-1,0],
 ["conjunction",widths,"return reviewMeet(reviewMeet(origin, limits), reviewMeet(fresh, within))",
  "return reviewNot(reviewMeet(reviewNot(reviewMeet(origin, limits)), reviewNot(reviewMeet(fresh, within))))",
  "reviewStore",[10,8,1,8,0,1,0],0,1],
 ["authority",widths,"if independent != 1 { return -1 }","if independent != 1 { return 1 }","reviewExit",[1,1,0],-1,1],
 ["owner-epoch",envelope,"if expectedGeneration > maxGeneration { return -1 }\n  if ownerEpoch != expectedOwnerEpoch { return -1 }",
  "if expectedGeneration > maxGeneration { return -1 }","k3MemIdentity",[2,1,1,1,1,1,4,1],-1,1],
 ["allocation",envelope,"if ownerEpoch != expectedOwnerEpoch { return -1 }\n  if allocId != expectedAllocId { return -1 }\n  if generation != expectedGeneration { return -1 }",
  "if ownerEpoch != expectedOwnerEpoch { return -1 }\n  if generation != expectedGeneration { return -1 }","k3MemIdentity",[1,1,3,1,1,1,4,1],-1,1],
 ["generation",envelope,"if allocId != expectedAllocId { return -1 }\n  if generation != expectedGeneration { return -1 }",
  "if allocId != expectedAllocId { return -1 }","k3MemIdentity",[1,1,1,1,2,1,4,1],-1,1],
 ["exhaustion",envelope,"if generation >= maxGeneration { return -1 }",
  "if generation > maxGeneration { return -1 }","k3MemIdentityNext",[1,1,1,1,4,4,1],-1,1],
 ["page-room",envelope,"if chunkBytes > roomBytes { return -1 }",
  "if chunkBytes < 0 { return -1 }","k3MemChunk",[11,0,10,0,2,1],-1,1],
 ["last-slot",envelope,"if activeChunks >= maxChunks { return -1 }",
  "if activeChunks > maxChunks { return -1 }","k3MemChunk",[1,0,10,2,2,1],-1,1],
 ["child-limit",envelope,"if childMem > parentMem { return -1 }\n  if childFuel > parentFuel { return -1 }\n  if childSteps > parentSteps { return -1 }",
  "if childMem < 0 { return -1 }","k3MemEnvelope",[3,2,1,2,1,2,1],-1,1],
 ["cancel-guard",envelope,"if cancelRequested == 1 { return -1 }",
  "if cancelRequested == 3 { return -1 }","k3MemCancel",[1,0],-1,1],
 ["worker-guard",envelope,"if workerActiveOnCancel == 1 { return -1 }",
  "if workerActiveOnCancel == 3 { return -1 }","k3MemCancel",[0,1],-1,1],
 ["admission-or",envelope,"let joined: Int = k3MemAnd(k3MemAnd(identityV, chunkV), k3MemAnd(envelopeV, cancelV))",
  "let joined: Int = k3MemOr(k3MemOr(identityV, chunkV), k3MemOr(envelopeV, cancelV))","k3MemAdmit",[-1,0,1,0,0,1],-1,1],
 ["domain",envelope,"if v > 1 { return 0 }\n  if v < -1 { return 0 }",
  "if v > 2 { return 0 }\n  if v < -128 { return 0 }","k3MemAnd",[-128,1],0,1],
 ["stale-evidence",envelope,"if v > 1 { return 0 }\n  if v < 0 { return 0 }",
  "if v > 2 { return 0 }\n  if v < 0 { return 0 }","k3MemIdentity",[1,1,1,1,1,1,4,2],0,1],
 ["bad-id",envelope,"if v < 1 { return 0 }",
  "if v < -128 { return 0 }","k3MemIdentity",[-128,-128,-128,-128,-128,-128,-128,1],0,1],
 ["unknown-class",ownerClass,"if ownership != 1 { return 0 }",
  "if ownership != 1 { return -1 }","ownerClassEvidence",[1,0,0,-1],0,-1],
 ["class-fallback",ownerClass,"_ => return -1",
  "_ => return 1","ownerClassExit",[0],-1,1]
];

// A survivor is not a proof of equivalence. Exhaust this complete Bool domain.
async function booleanControl(root){
 const file=new URL("../../"+example,import.meta.url);
 const original=readFileSync(file);
 const source=original.toString("utf8").replaceAll("\r\n","\n");
 if(source.split("if value {").length!==2)return "unresolved";
 const variant=source.replace("if value {","if value == true {");
 for(const [arg,expected] of [[0,333],[1,777]]){
  const baseline=await observe(root,source,"boolToInt",[arg]);
  const candidate=await observe(root,variant,"boolToInt",[arg]);
  if(baseline.signature!=="Bool"||candidate.signature!=="Bool")return "unresolved";
  if(baseline.actual!==expected||candidate.actual!==expected)return "unresolved";
  continue;
 }
 if(sha(original)!==sha(readFileSync(file)))return "source-drift";
 return "equivalent";
}

async function review(){
 const root=mkdtempSync(join(tmpdir(),"galerina-mutation-review-"));
 try{
  return await reviewIn(root);
 }finally{
  rmSync(root,{recursive:true,force:true,maxRetries:3,retryDelay:50});
 }
}
async function reviewIn(root){
 const files=new Map();
 const ids=new Set();
 for(const [id,file] of claims){
  if(ids.has(id))return 1;
  ids.add(id);
  if(files.has(file))continue;
  const url=new URL("../../"+file,import.meta.url);
  files.set(file,{url,digest:sha(readFileSync(url))});
  continue;
 }
 const results=[];
 for(const [id,file,...data] of claims){
  const {url}=files.get(file);
  const [run]=await Promise.allSettled([observeClaims(root,url,[[id,...data]])]);
  if(run.status!=="fulfilled"||run.value.length!==1){
   results.push(id+"=unresolved");
   continue;
  }
  results.push(run.value[0]);
  continue;
 }
 const [control]=await Promise.allSettled([booleanControl(root)]);
 const proof=control.status==="fulfilled"?control.value:"unresolved";
 for(const {url,digest} of files.values()){
  if(sha(readFileSync(url))!==digest)return 1;
  continue;
 }
 console.log(results.join(" ")+" bool-control="+proof);
 if(proof!=="equivalent")return 1;
 if(results.length!==30||results.some(r=>!r.endsWith("=detected")))return 1;
 return 0;
}
const [outcome]=await Promise.allSettled([review()]);
process.exitCode=outcome.status==="fulfilled"?outcome.value:1;
