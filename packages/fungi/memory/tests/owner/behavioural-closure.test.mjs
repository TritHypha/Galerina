import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {
 BEHAVIOURAL_CLOSURE_PINS,verifyClosureModule,loadBehaviouralClosureModules,
 createClosureCopyCustody,runBehaviouralClosure,runCrossRepositoryClosure,
 evaluateLifecycleClosure,
} from "../../host/behavioural-closure.mjs";
import {buildBehaviouralClosureGate} from "../../wasm/behavioural-closure-gate.mjs";
import {reviewHistoricalPins} from "../../verification/historical-pin-review.mjs";
import {LIFECYCLE_REFERENCE} from "../../verification/behavioural-closure-reference.mjs";

const modules=loadBehaviouralClosureModules();
const g=modules.closure;
const identity={epoch:3,allocation:5,generation:7};
const open=(changes={})=>createClosureCopyCustody({
 ...identity,bytes:Uint8Array.from([11,22,33,44]),maxCopyBytes:8,maxCopies:3,...changes,
});

test("closure gate passes strict checks and two identical zero-import builds",async()=>{
 const root=fileURLToPath(new URL("../../../../../",import.meta.url));
 const check=spawnSync(process.execPath,[root+"galerina.mjs","check",
  "packages/fungi/memory/src/behavioural-closure-gate.fungi","--strict-types","--strict-governance"],
  {cwd:root,encoding:"utf8",timeout:120000});
 assert.equal(check.status,0,check.stdout+check.stderr);
 const built=await buildBehaviouralClosureGate();
 assert.equal(built.wasm.length,BEHAVIOURAL_CLOSURE_PINS.closure.size);
 assert.equal(createHash("sha256").update(built.wasm).digest("hex"),BEHAVIOURAL_CLOSURE_PINS.closure.sha256);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(built.wasm)),[]);
 const source=readFileSync(new URL("../../src/behavioural-closure-gate.fungi",import.meta.url),"utf8");
 const code=source.replace(/\/\/.*$/gm,"").replace(/"(?:[^"\\]|\\.)*"/g,'""');
 assert.doesNotMatch(code,/\b(else\s+if|try|catch|throw|NULL|null|NaN)\b/);
 for(const line of code.split("\n")){
  if(/^\s*if\b/.test(line))assert.match(line,/\{\s*return\b.*\}\s*$/);
 }
 const matches=code.match(/match\s+\w+\s*\{[^}]*\}/g)||[];
 assert.equal(matches.length,3);
 for(const block of matches)assert.match(block,/_\s*=>\s*return\s+-?\d+\s*\}$/);
});

test("closure loader refuses altered, truncated and missing module bytes",()=>{
 assert.equal(modules.k3,1);
 for(const pin of Object.values(BEHAVIOURAL_CLOSURE_PINS)){
  const bytes=readFileSync(new URL(pin.path,new URL("../../host/behavioural-closure.mjs",import.meta.url)));
  assert.equal(verifyClosureModule(bytes,pin).k3,1);
  const changed=Buffer.from(bytes);changed[changed.length-1]^=1;
  assert.equal(verifyClosureModule(changed,pin).k3,-1);
  assert.equal(verifyClosureModule(bytes.subarray(1),pin).k3,-1);
  assert.equal(verifyClosureModule(undefined,pin).k3,-1);
 }
});

test("all twenty lifecycle predicates, widths, trits and copy custody match independent references",()=>{
 const r=runBehaviouralClosure();
 assert.equal(r.k3,1);
 assert.equal(r.authorityReleased,false);
 assert.equal(r.lifecycle.covered,20);
 assert.equal(r.lifecycle.rows.length,20);
 for(const row of r.lifecycle.rows){
  assert.equal(row.k3,1,row.code);
  assert.ok(row.checked>0,row.code);
 }
 assert.equal(r.lifecycle.rows.reduce((n,row)=>n+row.checked,0),4906);
 assert.equal(r.widths.checked,1368);
 assert.equal(r.trits.checked,516);
 assert.equal(r.custody.checked,337);
});

test("each changed lifecycle predicate is detected independently",()=>{
 for(const spec of LIFECYCLE_REFERENCE){
  const changed={...modules.owner,[spec.name]:(...args)=>{
   const value=modules.owner[spec.name](...args);
   return value===1?-1:1;
  }};
  const r=evaluateLifecycleClosure({...modules,owner:changed});
  assert.equal(r.k3,-1,spec.code);
  assert.deepEqual(r.rows.filter(row=>row.k3!==1).map(row=>row.code),[spec.code]);
 }
 const missing={...modules.owner};
 delete missing.k3LifeM20Complete;
 assert.equal(evaluateLifecycleClosure({...modules,owner:missing}).k3,-1);
});

test("composed owner admission refuses a failure in every lifecycle obligation",()=>{
 const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
 const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
 const base=Object.fromEntries(keys.map((k,i)=>[k,good[i]]));
 const run=changes=>modules.owner.ownerAdmissionK3(...keys.map(k=>({...base,...changes})[k]));
 assert.equal(run({}),1);
 const failures=[
  {cleanupDone:0},{classToken:2},{generation:2147483646},{wipeTick:2},{tracked:0},
  {generation:1},{stuckBytes:1},{retainedBytes:3},{leases:1},{nowTick:2},
  {cancel:1},{restart:-1},{resetRef:1},{eraseProven:0},{aliasExpired:1},
  {owner:2},{allocation:5},{consumedCount:2},{quarantineBytes:2},{evidence:0},
 ];
 failures.forEach((failure,i)=>assert.notEqual(run(failure),1,"M"+(i+1)));
});

test("closure policy combines, compares and orders evidence fail-closed",()=>{
 const values=[-128,-2,-1,0,1,2];
 for(const a of values)for(const b of values){
  const combined=a===-1||b===-1?-1:a===1&&b===1?1:0;
  assert.equal(g.closureCombineK3(a,b),combined);
  const valid=v=>v===-1||v===0||v===1;
  assert.equal(g.closureCompareK3(a,b),valid(a)&&valid(b)&&a===b?1:-1);
 }
 for(const [previous,id,checked,want] of [
  [0,1,1,1],[19,20,1,1],[-1,0,1,-1],[20,21,1,-1],[21,22,1,-1],
  [0,2,1,-1],[1,1,1,-1],[0,1,0,0],[0,1,-1,0],
 ])assert.equal(g.closureStepK3(previous,id,checked),want);
 assert.equal(g.closureFinishK3(20,1,1,1,1),1);
 assert.equal(g.closureFinishK3(19,1,1,1,1),0);
 assert.equal(g.closureFinishK3(21,1,1,1,1),0);
 for(let i=0;i<4;i++)for(const v of [-1,0,2]){
  const args=[1,1,1,1];args[i]=v;
  assert.equal(g.closureFinishK3(20,...args),v===-1?-1:0);
  assert.equal(g.closureFinishK3(0,...args),v===-1?-1:0);
 }
});

test("width and trit gates preserve boundaries and missing evidence",()=>{
 for(const [value,source,destination,evidence,want] of [
  [-128,8,8,1,1],[127,8,32,1,1],[128,32,8,1,-1],[-129,32,8,1,-1],
  [-32768,16,16,1,1],[32767,16,32,1,1],[32768,32,16,1,-1],[-32769,32,16,1,-1],
  [128,8,64,1,-1],[1,64,8,1,0],[1,8,64,1,0],[1,8,8,0,0],[1,8,8,2,0],
  [-2147483648,32,32,1,1],[2147483647,32,32,1,1],
 ])assert.equal(g.closureWidthK3(value,source,destination,evidence),want);
 assert.equal(g.closureDecodeTritK3(1),1);
 assert.equal(g.closureDecodeTritK3(128),0);
 assert.equal(g.closureDecodeTritK3(255),-1);
 assert.equal(g.closureTritCanonicalK3(128),1);
 assert.equal(g.closureTritCanonicalK3(0),-1);
});

test("copy policy enforces identity, capacity and retirement rules",()=>{
 const base=[1,1,4,4,8,1,2];
 const cases=[
  [{},1],[{0:-1},-1],[{0:0},0],[{0:2},0],[{1:0},-1],[{1:2},-1],
  [{2:0},-1],[{2:5},-1],[{4:0},-1],[{3:-1},-1],[{3:9},-1],
  [{6:0},-1],[{5:-1},-1],[{5:2},-1],[{3:0,2:8},1],
 ];
 for(const [changes,want] of cases){
  const args=[...base];for(const [k,v] of Object.entries(changes))args[Number(k)]=v;
  assert.equal(g.closureCopyAdmitK3(...args),want,JSON.stringify(args));
 }
 for(const [args,want] of [
  [[1,1,1],1],[[-1,1,1],-1],[[0,1,1],0],[[2,1,1],0],
  [[1,0,1],-1],[[1,1,-1],-1],[[1,1,0],0],[[1,1,2],0],
 ])assert.equal(g.closureWipeK3(...args),want);
 for(const [args,want] of [
  [[1,1,0],1],[[-1,1,0],-1],[[0,1,0],0],[[2,1,0],0],
  [[1,0,0],-1],[[1,1,1],-1],[[1,1,-1],-1],
 ])assert.equal(g.closureReleaseK3(...args),want);
});

test("private copies enforce byte limits and bind every identity field",()=>{
 const c=open({maxCopyBytes:7});
 assert.equal(c.k3,1);
 const first=c.copy(identity);
 assert.equal(first.k3,1);
 assert.deepEqual(c.inspect(),{active:1,quarantined:false,outstanding:1,usedBytes:4});
 assert.equal(c.copy(identity).k3,-1);
 for(const field of ["epoch","allocation","generation"]){
  const wrong={...identity,[field]:identity[field]+1};
  assert.equal(c.copy(wrong).k3,-1);
  assert.equal(c.read(wrong,first.token,0).k3,-1);
  assert.equal(c.retire(wrong,first.token).k3,-1);
  assert.equal(c.release(wrong).k3,-1);
 }
 assert.equal(c.copy({}).k3,0);
 assert.equal(c.read(identity,first.token,0).value,11);
 assert.equal(c.read(identity,first.token,3).value,44);
 for(const index of [-1,4,0.5])assert.equal(c.read(identity,first.token,index).k3,-1);
 assert.equal(c.read(identity,{},0).k3,-1);
 assert.equal(c.retire(identity,{}).k3,-1);
 assert.equal(c.release(identity).k3,-1);
 assert.equal(c.retire(identity,first.token).k3,1);
 assert.deepEqual(c.inspect(),{active:1,quarantined:false,outstanding:0,usedBytes:0});
 assert.equal(c.read(identity,first.token,0).k3,-1);
 assert.equal(c.release(identity).k3,1);
 assert.equal(c.release(identity).k3,-1);
 assert.equal(c.copy(identity).k3,-1);
 assert.equal(c.retire(identity,first.token).k3,-1);
 assert.equal(c.read(identity,first.token,0).k3,-1);
});

test("copy custody rejects malformed inputs without invoking accessors",()=>{
 let accessed=0;
 const getter={...identity,bytes:Uint8Array.of(1),maxCopyBytes:8,maxCopies:3};
 Object.defineProperty(getter,"epoch",{enumerable:true,get(){accessed++;return 3;}});
 assert.equal(createClosureCopyCustody(getter).k3,0);
 assert.equal(accessed,0);
 const valid={...identity,bytes:Uint8Array.of(1),maxCopyBytes:8,maxCopies:3};
 assert.equal(createClosureCopyCustody(new Proxy(valid,{})).k3,0);
 for(const changes of [
  {epoch:0},{allocation:-1},{generation:1.5},{maxCopyBytes:0},{maxCopies:0},
  {maxCopies:1025},{bytes:new Uint8Array()}, {bytes:[1,2]},
  {bytes:new Uint16Array(2)},{bytes:new Uint8Array(65537)},
  {bytes:new Uint8Array(new SharedArrayBuffer(2))},{extra:1},
 ])assert.equal(open(changes).k3,0);
 const backing=Uint8Array.from([99,1,2,99]);
 const c=open({bytes:backing.subarray(1,3),maxCopies:1024});
 const copy=c.copy(identity);
 assert.equal(c.read(identity,copy.token,0).value,1);
 assert.equal(c.read(identity,copy.token,1).value,2);
 assert.equal(c.read(identity,copy.token,2).k3,-1);
 backing[1]=50;
 assert.equal(c.read(identity,copy.token,0).value,1);
});

test("#13 live read-only SLIDE and Lyth checks agree within their stated profiles",async()=>{
 const r=await runCrossRepositoryClosure();
 assert.equal(r.k3,1,JSON.stringify(r.mismatches));
 assert.equal(r.checked,2149);
 assert.equal(r.rows.length,20);
 assert.equal(r.fullLifecycleParity,0);
 assert.equal(r.int64ProfileDifferences,153);
 assert.equal(r.authorityReleased,false);
 const missing=fileURLToPath(new URL("./absent-reference-repository/",import.meta.url));
 const absent=await runCrossRepositoryClosure({slideRoot:missing});
 assert.equal(absent.k3,0);
 assert.equal(absent.authorityReleased,false);
});

test("historical pins remain unchanged and rebuilt differences are isolated",async()=>{
 const r=await reviewHistoricalPins();
 assert.equal(r.length,3);
 for(const row of r){
  assert.equal(row.k3,1,row.name);
  assert.equal(row.repinned,false);
 }
 assert.equal(g.closureHistoricalPinK3(1,1,1,2),1);
 for(let i=0;i<3;i++)for(const v of [-1,0,2]){
  const args=[1,1,1,2];args[i]=v;
  assert.equal(g.closureHistoricalPinK3(...args),v===-1?-1:0);
 }
 assert.equal(g.closureHistoricalPinK3(1,1,1,1),-1);
 assert.equal(g.closureHistoricalPinK3(1,1,1,3),-1);
});
