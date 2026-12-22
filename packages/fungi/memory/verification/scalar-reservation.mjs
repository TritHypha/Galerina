// M03 reference verification only. From Galerina with both sibling repositories.
// No verification dependencies are imported by the memory runtime.
import assert from "node:assert/strict";
import {join,resolve} from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
import {readFileSync,mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {createOwner,createAccessPort,beginReservationReview,finishReservationReview} from "../host/owner.mjs";

assert.equal(resolve("."),fileURLToPath(new URL("../../../../",import.meta.url)).slice(0,-1));
const load=path=>import(pathToFileURL(resolve(path)).href);
const route=await load("../SLIDE/src/galerina-scalar-requirement-block-route.mjs");
const {portableVeoReferenceContext}=await load("../SLIDE/src/portable-veo.mjs");
const {encodeWorkloadResourceCeiling}=await load("../lyth-weaver/tools/admission/manifests.ts");
const {REQUIREMENT_BLOCK_SCHEMA}=await load("../lyth-weaver/tools/requirement/block.ts");
const {bindRequirementProofToScalarRoute:bind,isIssuedRouteBinding:issued}=await load("../lyth-weaver/tools/route/scalar-route-binding.ts");
const root=mkdtempSync(join(tmpdir(),"owner-scalar-"));
const product="packages/fungi/products/galerina/rd0858-unit4-scalar-oracle";
const loadProduct=name=>{
 const value=readFileSync(join(product,name));
 assert.deepEqual(value,readFileSync(join("../SLIDE/tests/fixtures/galerina-rd0858-scalar-oracle",name)));
 return Uint8Array.from(value);
};
const sourceBytes=loadProduct("scalar-oracle.fungi");
const checkedArtifactBytes=loadProduct("scalar-oracle.checked.json");
const context=portableVeoReferenceContext();
const gates=Object.freeze({identity:1,provenance:1,target:1,effects:1,policy:1,revocation:1,validation:1,memory:1});

const digest=data=>createHash("sha256").update(data).digest("hex");
assert.equal(digest(sourceBytes),"bd5993a9d28ef4073e3e4e80ad6fcb0cab3fcc75b6d65d0d220f7e7ba1043544");
assert.equal(digest(checkedArtifactBytes),"fed82a6e905f51060c3a87d7da89b87b8ed7ebefd1f34dcedfddb4ee5e6ea9f5");

const ceiling=encodeWorkloadResourceCeiling({resources:[{resourceKind:"bytes",ceiling:65536},{resourceKind:"steps",ceiling:8}]});
assert.equal(ceiling.outcome,"OK");
const current=Object.freeze({currentPolicyIdentity:context.policyDigest,currentTargetIdentity:context.targetDigest,
 currentPlatformProfileIdentity:"profile:trit.scalar.v1",currentPublicKeyEpoch:"epoch:unsigned-reference",currentRevocationEpoch:"rev:0"});
const requirementRecord=Object.freeze({schemaVersion:REQUIREMENT_BLOCK_SCHEMA,
 requirementDigest:"sha256:"+digest(sourceBytes),
 workloadResourceCeilingIdentity:ceiling.digest,expectedOutputKindIdentity:"enc:k3-outcome-text",
 policyIdentity:current.currentPolicyIdentity,targetIdentity:current.currentTargetIdentity,
 platformProfileIdentity:current.currentPlatformProfileIdentity,publicKeyEpoch:current.currentPublicKeyEpoch,
 revocationEpoch:current.currentRevocationEpoch});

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


const expectedWasm="267da420de346fa8e8658747c4fe6d0f70c598971bf0c4e2396294fc22799244";
async function reviewModule(){
 if(process.argv.length===3)return readFileSync(process.argv[2]);
 assert.equal(process.argv.length,2);
 const {compile}=await load("packages/fungi/core/tensor-plugin/wasm/build.mjs");
 const code=readFileSync("packages/fungi/core/memory-lifecycle/src/reservation-review.fungi","utf8").replaceAll("\r\n","\n");
 return (await compile(code,"reservation-review.fungi")).wasm;
}
const bytes=await reviewModule();
assert.equal(digest(bytes),expectedWasm);
const verifier=new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(verifier),[]);
const gate=new WebAssembly.Instance(verifier).exports;
const ledger=join(root,"ledger");
const profile=()=>({page:4096,cap:131072,applicable:131072,outside:0,slots:2,measured:1,expires:Date.now()+55000});
const port=createAccessPort(ledger,profile(),0);
const owner=createOwner(join(root,"journal"),1,4,1,port);
function reserve(size=65536,steps=8){
 const h=owner.handle();
 const issued=port.decide(owner,{...base,...h,bytes:size,steps,parentSteps:8},{...grant,...h});
 assert.equal(issued.exit,1);
 return issued.ticket;
}

// Take the observation before executing the route. No previous receipt,
// identity, previously computed proof or caller-supplied callback is accepted.
async function compare(ticket){
 const token=beginReservationReview(port,ticket);
 if(token.exit!==1)return Object.freeze({exit:-1,authorityReleased:false});
 const scope=[1,token.operation,token.bytes,token.steps];
 if(gate.reservationReviewEvidence(...scope,1,-128,-128)===-1){
  finishReservationReview(port,ticket,token);
  return Object.freeze({exit:-1,authorityReleased:false});
 }
 const receipt=await route.executeGalerinaScalarRequirementBlockRoute({
  checkedArtifactBytes,sourceBytes,workDirectory:mkdtempSync(join(root,"reference-")),context,gates,budgets:{steps:8}
 });
 assert.equal(receipt.status,"ROUTE_GREEN_REFERENCE_ONLY");
 assert.equal(receipt.authorityReleased,false);
 assert.equal(receipt.executionPolicy.leasesPerExecution,1);
 assert.deepEqual(receipt.executions.map(row=>row.input),[-1,0,1]);
 const expectation=Object.freeze({routeDigest:receipt.routeDigest,checkedSnapshotDigest:receipt.checkedSnapshotDigest,
  semanticDigest:receipt.derivation.semanticDigest,packageSetDigest:receipt.physical.packageSetDigest});
 const observation=route.verifyGalerinaScalarRequirementBlockRouteReceipt(receipt,expectation);
 assert.equal(observation.status,"VERIFIED_REFERENCE_ONLY");
 assert.equal(observation.authorityReleased,false);
 assert.equal(observation.verdict,1);
 const proof=await bind({requirementRecord,retainedBytes:Uint8Array.from(sourceBytes),
  ceilingBytes:Uint8Array.from(ceiling.bytes),current,routeReceipt:receipt,routeExpectation:expectation});
 assert.equal(proof.status,"ROUTE_BOUND");
 assert.equal(proof.authorityReleased,false);
 assert.equal(proof.admissionAuthority,false);
 assert.equal(issued(proof),true);
 assert.equal(issued({...proof}),false);
 const exact=proof.requirementDigest===requirementRecord.requirementDigest&&
  Object.keys(expectation).every(field=>proof[field]===expectation[field]);
 const end=finishReservationReview(port,ticket,token);
 const args=[...scope,end.memory,observation.verdict,1];
 const evidence=gate.reservationReviewEvidence(...args);
 const exit=gate.reservationReviewExit(...args,exact?1:-1);
 assert.equal(finishReservationReview(port,ticket,token).exit,-1);
 return Object.freeze({generation:token.generation,evidence,exit,authorityReleased:false});
}

const old=reserve();
const stale=compare(old);
assert.equal(port.cancel(old).exit,1);
const next=reserve();
const replaced=await stale;
assert.deepEqual(replaced,{generation:1,evidence:-1,exit:-1,authorityReleased:false});
const pending=compare(next);
assert.equal((await compare(next)).exit,-1);
const fresh=await pending;
assert.deepEqual(fresh,{generation:2,evidence:1,exit:1,authorityReleased:false});
assert.equal((await compare(next)).exit,-1);
assert.equal(port.run(next,"unverified",fresh).reason,"AUTHORITY");
assert.equal(port.inspect().used,65536);
assert.equal(port.cancel(next).exit,1);
for(const [size,steps] of [[65535,8],[65536,7]]){
 const short=reserve(size,steps);
 assert.equal((await compare(short)).exit,-1);
 assert.equal(port.cancel(short).exit,1);
 continue;
}
const last=reserve();
const fenced=compare(last);
const successor=createAccessPort(ledger,profile(),1);
const restarted=await fenced;
assert.deepEqual(restarted,{generation:5,evidence:-128,exit:-1,authorityReleased:false});
assert.equal(successor.inspect().quarantined,1);
assert.equal(successor.inspect().used,65536);
assert.equal(successor.close(),1);
assert.equal(owner.close(),1);
assert.equal(port.close(),1);
console.log(JSON.stringify({profile:current.currentPlatformProfileIdentity,subject:requirementRecord.requirementDigest,
 replaced,fresh,restarted,quarantinedBytes:65536,authorityReleased:false}));
