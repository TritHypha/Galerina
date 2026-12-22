import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {reviewFungiApp,verifyAppReceipt} from "../lib/fungi-app-mutations.mjs";
import {checkClaims,observeClaims} from "../lib/fungi-mutation-engine.mjs";
import {compile} from "../../packages/fungi/core/tensor-plugin/wasm/build.mjs";

const source=`@version 1
pure flow price(count: Int) -> Int
contract { intent { "A small synthetic app with a quantity threshold." } effects {} }
{
  if count < 2 { return 8 }
  return 5
}
`;
const changes=[
 ["lower","count < 2","count <= 2","price",[2],5,8],
 ["amount","return 8","return 9","price",[1],8,9]
];
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),"fungi-app-fixture-"));
 const file=join(dir,"order.fungi");
 writeFileSync(file,source,{flag:"wx"});
 return {dir,file};
}

test("the normal user test can register an application outside the workspace",async()=>{
 const {file}=fixture();
 const result=await reviewFungiApp(pathToFileURL(file),changes);
 assert.equal(readFileSync(file,"utf8"),source);
 assert.deepEqual(result,{exit:1,claims:["lower=detected","amount=detected"]});
});

test("an application gets no credit for surviving and unobservable changes",async()=>{
 const {file}=fixture();
 const result=await reviewFungiApp(pathToFileURL(file),[changes[0],
  ["miss","count < 2","count <= 2","price",[1],8,5],
  ["broken","return 8","return )","price",[1],8,5]]);
 assert.deepEqual(result,{exit:-1,claims:["lower=detected","miss=survived","broken=unresolved"]});
 assert.equal(readFileSync(file,"utf8"),source);
 assert.equal((await reviewFungiApp(new URL(import.meta.url),changes)).exit,-1);
});

test("compiled faults require the predicted observation and preserve the original",async()=>{
 const {file,dir}=fixture();
 const rows=[...changes,
  ["miss","count < 2","count <= 2","price",[1],8,5],
  ["broken","return 8","return )","price",[1],8,5],
  ["trap","return 8","return 1 / count","price",[0],8,0],
  ["wrong","return 8","return 9","price",[1],8,7],
  ["base","return 8","return 9","price",[1],5,9],
  ["missing","return 8","return 9","absent",[1],8,9],
  ["ambiguous","return","return 9","price",[1],8,9],
  ["dollar","return 8","$&","price",[1],8,9],
  ["different-type","count: Int","count: Bool","price",[1],8,9]
 ];
 assert.deepEqual(await observeClaims(dir,file,rows),[
  "lower=detected","amount=detected","miss=survived","broken=unresolved","trap=unresolved",
  "wrong=unresolved","base=unresolved","missing=unresolved","ambiguous=unresolved",
  "dollar=unresolved","different-type=unresolved"
 ]);
 assert.equal(readFileSync(file,"utf8"),source);
});

test("catalogues are bounded and cannot smuggle numeric conversions or duplicate identifiers",()=>{
 const row=changes[0];
 assert.equal(checkClaims(changes),true);
 const access=Object.defineProperty([row],0,{get(){assert.fail("getter was called")}});
 const forged=Object.assign([row],{toJSON(){assert.fail("override was called")}});
 for(const data of [access,forged,new Proxy([row],{}),[],[row,row],Array(33).fill(row),[["../x",...row.slice(1)]],
  [[...row.slice(0,4),[2147483648],5,8]],[[...row.slice(0,4),[-0],5,8]],
  [[...row.slice(0,4),Array(1),5,8]],[[...row.slice(0,4),[0.5],5,8]],
  [[...row.slice(0,6),5]],[[...row,"extra"]],Array(1)]){
  assert.equal(checkClaims(data),false);
  continue;
 }
 return;
});

test("foreign, incomplete, timed out or duplicated reports cannot pass",()=>{
 const digest="a".repeat(64);
 const stdout=digest+" lower=detected amount=detected\n";
 const receipt={status:0,timedOut:false,outputLimitExceeded:false,cleanupAttempted:false,
  cleanupAcknowledged:false,processClear:true,stdout,stderr:"",
  stdoutBytes:Buffer.byteLength(stdout),stderrBytes:0};
 assert.equal(verifyAppReceipt(receipt,digest,changes).exit,1);
 for(const patch of [{timedOut:true},{processClear:false},{status:1},{stdout:stdout.repeat(2)},
  {cleanupAttempted:true},{stderr:"x"},{stdoutBytes:2},{processClear:0},{outputLimitExceeded:true},
  {stdout:stdout.replace("lower","other")},{stdout:stdout.replace(digest,"b".repeat(64))}]){
  assert.equal(verifyAppReceipt({...receipt,...patch},digest,changes).exit,-1);
  continue;
 }
 return;
});

test("the Galerina testing policy distinguishes disagreement, missing proof and survival",async()=>{
 const url=new URL("../../packages/fungi/core/mutation-testing/src/observations.fungi",import.meta.url);
 const {exports:g}=await compile(readFileSync(url,"utf8"),"observations.fungi");
 let cells=0;
 for(const a of [-1,0,1,2])for(const b of [-1,0,1,2])for(const c of [-1,0,1,2])for(const d of [-1,0,1,2]){
  const wanted=a!==c||c===d?0:b===c?-1:b===d?1:0;
  const result=g.mutationEvidence(a,b,c,d);
  assert.equal(result,wanted);
  assert.equal(g.mutationExit(result),wanted===1?1:-1);
  cells++;
 }
 assert.equal(cells,256);
});
