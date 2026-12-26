import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const mem=new URL("../../",import.meta.url);
const read=p=>fs.readFileSync(new URL(p,mem),"utf8");
const H="host/behavioural-closure.mjs";
const P="src/behavioural-closure-gate.fungi";
let serial=0;

function replaceOnce(text,before,after){
 assert.equal(text.split(before).length,2,"unique mutation anchor: "+before);
 return text.replace(before,()=>after);
}
async function loadHost(changes=[]){
 const base=new URL(H,mem);
 let text=read(H);
 for(const [a,b] of changes)text=replaceOnce(text,a,b);
 text=text.replaceAll("import.meta.url",JSON.stringify(base.href));
 text=text.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g,
  (_,prefix,quote,spec)=>prefix+JSON.stringify(new URL(spec,base).href));
 text+="\n// behavioural closure variant "+(++serial)+"\n";
 return import("data:text/javascript;base64,"+Buffer.from(text).toString("base64"));
}

const id={epoch:3,allocation:5,generation:7};
const input=(changes={})=>({...id,bytes:Uint8Array.from([11,22,33,44]),maxCopyBytes:8,maxCopies:3,...changes});

function hostChecks(h){
 const m=h.loadBehaviouralClosureModules();
 assert.equal(m.k3,1);
 for(const pin of Object.values(h.BEHAVIOURAL_CLOSURE_PINS)){
  const bytes=fs.readFileSync(new URL(pin.path,new URL(H,mem)));
  assert.equal(h.verifyClosureModule(bytes,pin).k3,1);
  const bad=Buffer.from(bytes);bad[bad.length-1]^=1;
  assert.equal(h.verifyClosureModule(bad,pin).k3,-1);
  assert.equal(h.verifyClosureModule(bytes,{...pin,sha256:"0".repeat(64)}).k3,-1);
 }
 const r=h.runBehaviouralClosure();
 assert.equal(r.k3,1);
 assert.equal(r.authorityReleased,false);
 assert.equal(r.lifecycle.covered,20);

 const changed={...m.owner,k3LifeM07Stuck:()=>1};
 assert.equal(h.evaluateLifecycleClosure({...m,owner:changed}).k3,-1);
 const changedLife={...m.lifecycle,k3LifeM01Cleanup:()=>2};
 assert.equal(h.evaluateLifecycleClosure({...m,lifecycle:changedLife}).k3,-1);

 const source=Uint8Array.from([99,11,22,33,44]);
 const c=h.createClosureCopyCustody(input({bytes:source.subarray(1)}));
 assert.equal(c.k3,1);
 const a=c.copy(id);
 assert.equal(a.k3,1);
 source[1]=77;
 assert.equal(c.read(id,a.token,0).value,11);
 assert.equal(c.read(id,a.token,3).value,44);
 assert.equal(c.read(id,a.token,4).k3,-1);
 assert.equal(c.read(id,a.token,-1).k3,-1);
 for(const field of ["epoch","allocation","generation"]){
  const wrong={...id,[field]:id[field]+1};
  assert.equal(c.copy(wrong).k3,-1);
  assert.equal(c.read(wrong,a.token,0).k3,-1);
  assert.equal(c.retire(wrong,a.token).k3,-1);
  assert.equal(c.release(wrong).k3,-1);
 }
 assert.equal(c.copy({}).k3,0);
 const b=c.copy(id);assert.equal(b.k3,1);
 assert.equal(c.copy(id).k3,-1);
 assert.equal(c.release(id).k3,-1);
 assert.equal(c.retire(id,a.token).k3,1);
 assert.deepEqual(c.inspect(),{active:1,quarantined:false,outstanding:1,usedBytes:4});
 assert.equal(c.read(id,a.token,0).k3,-1);
 assert.equal(c.retire(id,a.token).k3,-1);
 assert.equal(c.retire(id,b.token).k3,1);
 assert.equal(c.release(id).k3,1);
 assert.equal(c.copy(id).k3,-1);
 assert.equal(c.read(id,b.token,0).k3,-1);
 assert.equal(c.retire(id,b.token).k3,-1);

 let accessed=0;
 const getter=input();
 Object.defineProperty(getter,"epoch",{enumerable:true,get(){accessed++;return 3;}});
 assert.equal(h.createClosureCopyCustody(getter).k3,0);
 assert.equal(accessed,0);
 assert.equal(h.createClosureCopyCustody(new Proxy(input(),{})).k3,0);
 assert.equal(h.createClosureCopyCustody(input({extra:1})).k3,0);
 for(const changes of [
  {epoch:0},{maxCopyBytes:0},{maxCopies:0},{maxCopies:1025},
  {bytes:new Uint8Array()},{bytes:new Uint16Array(2)},
  {bytes:new Uint8Array(65537)},{bytes:new Uint8Array(new SharedArrayBuffer(2))},
 ])assert.equal(h.createClosureCopyCustody(input(changes)).k3,0);
}

function policyChecks(g){
 const values=[-128,-1,0,1,2];
 for(const a of values)for(const b of values){
  assert.equal(g.closureCombineK3(a,b),a===-1||b===-1?-1:a===1&&b===1?1:0);
  const valid=v=>[-1,0,1].includes(v);
  assert.equal(g.closureCompareK3(a,b),valid(a)&&valid(b)&&a===b?1:-1);
 }
 for(const [args,want] of [
  [[0,1,1],1],[[19,20,2],1],[[-1,0,1],-1],[[20,21,1],-1],
  [[0,2,1],-1],[[0,1,0],0],
 ])assert.equal(g.closureStepK3(...args),want);

 for(const [args,want] of [
  [[-128,8,8,1],1],[[127,8,32,1],1],[[128,32,8,1],-1],[[-129,32,8,1],-1],
  [[-32768,16,16,1],1],[[32767,16,32,1],1],[[32768,32,16,1],-1],[[-32769,32,16,1],-1],
  [[128,8,64,1],-1],[[1,64,8,1],0],[[1,8,64,1],0],[[1,8,8,0],0],
  [[-2147483648,32,32,1],1],[[2147483647,32,32,1],1],
 ])assert.equal(g.closureWidthK3(...args),want);

 for(const [byte,value,canonical] of [[-1,0,-1],[0,0,-1],[1,1,1],[2,0,-1],[128,0,1],[254,0,-1],[255,-1,1],[256,0,-1]]){
  assert.equal(g.closureDecodeTritK3(byte),value);
  assert.equal(g.closureTritCanonicalK3(byte),canonical);
 }

 const base=[1,1,4,4,8,1,2];
 for(const [changes,want] of [
  [{},1],[{0:-1},-1],[{0:0},0],[{1:0},-1],[{2:0},-1],[{2:5},-1],
  [{3:-1},-1],[{3:9,2:1},-1],[{5:-1},-1],[{5:2},-1],[{3:0,2:8},1],
 ]){
  const args=[...base];for(const [k,v] of Object.entries(changes))args[Number(k)]=v;
  assert.equal(g.closureCopyAdmitK3(...args),want);
 }
 for(const [args,want] of [
  [[1,1,1],1],[[-1,1,1],-1],[[0,1,1],0],[[1,0,1],-1],[[1,1,-1],-1],[[1,1,0],0],
 ])assert.equal(g.closureWipeK3(...args),want);
 for(const [args,want] of [
  [[1,1,0],1],[[-1,1,0],-1],[[0,1,0],0],[[1,0,0],-1],[[1,1,1],-1],
 ])assert.equal(g.closureReleaseK3(...args),want);

 assert.equal(g.closureFinishK3(20,1,1,1,1),1);
 assert.equal(g.closureFinishK3(19,1,1,1,1),0);
 for(let i=0;i<4;i++){
  const denied=[1,1,1,1];denied[i]=-1;
  assert.equal(g.closureFinishK3(0,...denied),-1);
  const unknown=[1,1,1,1];unknown[i]=0;
  assert.equal(g.closureFinishK3(20,...unknown),0);
 }
 assert.equal(g.closureHistoricalPinK3(1,1,1,2),1);
 for(let i=0;i<3;i++){
  const denied=[1,1,1,2];denied[i]=-1;
  assert.equal(g.closureHistoricalPinK3(...denied),-1);
  const unknown=[1,1,1,2];unknown[i]=0;
  assert.equal(g.closureHistoricalPinK3(...unknown),0);
 }
 assert.equal(g.closureHistoricalPinK3(1,1,1,3),-1);
}

const hostMutants=[
 ["accept changed module hash","if (createHash(\"sha256\").update(captured).digest(\"hex\") !== pin.sha256)","if (false)"],
 ["ignore lifecycle mismatch","verdict = g.closureCombineK3(verdict, g.closureCombineK3(step, r.k3));","verdict = g.closureCombineK3(verdict, step);"],
 ["skip standalone lifecycle","for (const source of [\"lifecycle\", \"owner\"])","for (const source of [\"owner\"])"],
 ["skip owner lifecycle","for (const source of [\"lifecycle\", \"owner\"])","for (const source of [\"lifecycle\"])"],
 ["ignore epoch","observed.epoch === bound.epoch &&","true &&"],
 ["ignore allocation","observed.allocation === bound.allocation &&","true &&"],
 ["ignore generation","observed.generation === bound.generation ? 1 : -1","true ? 1 : -1"],
 ["allow extra input fields","if (keys.length !== fields.length) return undefined;",""],
 ["allow proxy input","if (!value || typeof value !== \"object\" || isProxy(value) || Array.isArray(value)) return undefined;","if (!value || typeof value !== \"object\" || Array.isArray(value)) return undefined;"],
 ["retain caller byte buffer","return new Uint8Array(buffer, typedOffset.call(value), length).slice();","return new Uint8Array(buffer, typedOffset.call(value), length);"],
 ["accept shared memory","if (!(buffer instanceof ArrayBuffer)) return undefined;",""],
 ["accept empty bytes","if (length < 1 || length > 65536) return undefined;","if (length > 65536) return undefined;"],
 ["accept oversized copy count","s.maxCopies > 1024","s.maxCopies > 1025"],
 ["omit copied byte charge","usedBytes += original.length;","usedBytes += 0;"],
 ["omit outstanding copy","outstanding += 1;","outstanding += 0;"],
 ["retain retired copy","copies.delete(token);",""],
 ["omit retired byte refund","usedBytes -= bytes.length;",""],
 ["allow out-of-range read","index >= bytes.length","index > bytes.length"],
 ["keep released custody active","active = 0;","active = 1;"],
 ["release authority","return Object.freeze({k3, authorityReleased: false, lifecycle, widths, trits, custody});","return Object.freeze({k3, authorityReleased: true, lifecycle, widths, trits, custody});"],
];

// Select explicit policy guards; each mutation changes a decision or a boundary.
const policyMutants=[
 ["closureCombineK3","if left == -1 { return -1 }","if left == -1 { return 0 }"],
 ["closureCombineK3","if right == -1 { return -1 }","if right == -1 { return 0 }"],
 ["closureCombineK3","if left != 1 { return 0 }","if left != 1 { return 1 }"],
 ["closureCombineK3","if right != 1 { return 0 }","if right != 1 { return 1 }"],
 ["closureCompareK3","if actual < -1 { return -1 }","if actual < -1 { return 1 }"],
 ["closureCompareK3","if actual > 1 { return -1 }","if actual > 1 { return 1 }"],
 ["closureCompareK3","if expected < -1 { return -1 }","if expected < -1 { return 1 }"],
 ["closureCompareK3","if expected > 1 { return -1 }","if expected > 1 { return 1 }"],
 ["closureCompareK3","if actual != expected { return -1 }","if actual != expected { return 1 }"],
 ["closureStepK3","if previous < 0 { return -1 }","if previous < 0 { return 1 }"],
 ["closureStepK3","if previous >= 20 { return -1 }","if previous >= 20 { return 1 }"],
 ["closureStepK3","if id != previous + 1 { return -1 }","if id != previous + 1 { return 1 }"],
 ["closureStepK3","if checked < 1 { return 0 }","if checked < 1 { return 1 }"],
 ["closureRangeK3","if value < low { return -1 }","if value <= low { return -1 }"],
 ["closureRangeK3","if value > high { return -1 }","if value >= high { return -1 }"],
 ["closureWidthContainsK3","8 => return closureRangeK3(value, -128, 127)","8 => return closureRangeK3(value, -128, 128)"],
 ["closureWidthContainsK3","16 => return closureRangeK3(value, -32768, 32767)","16 => return closureRangeK3(value, -32769, 32767)"],
 ["closureWidthContainsK3","_ => return 0","_ => return 1"],
 ["closureWidthK3","if evidence != 1 { return 0 }","if evidence != 1 { return 1 }"],
 ["closureWidthK3","if fromV != 1 { return fromV }","if fromV == -1 { return 1 }"],
 ["closureDecodeTritK3","1 => return 1","1 => return 0"],
 ["closureDecodeTritK3","255 => return -1","255 => return 1"],
 ["closureDecodeTritK3","_ => return 0","_ => return 1"],
 ["closureTritCanonicalK3","128 => return 1","128 => return -1"],
 ["closureTritCanonicalK3","_ => return -1","_ => return 1"],
 ["closureCopyAdmitK3","if identity == -1 { return -1 }","if identity == -1 { return 0 }"],
 ["closureCopyAdmitK3","if identity != 1 { return 0 }","if identity != 1 { return 1 }"],
 ["closureCopyAdmitK3","if active != 1 { return -1 }","if active != 1 { return 1 }"],
 ["closureCopyAdmitK3","if bytes < 1 { return -1 }","if bytes < 1 { return 1 }"],
 ["closureCopyAdmitK3","if usedBytes < 0 { return -1 }","if usedBytes < 0 { return 1 }"],
 ["closureCopyAdmitK3","if copies < 0 { return -1 }","if copies < 0 { return 1 }"],
 ["closureCopyAdmitK3","if copies >= maxCopies { return -1 }","if copies > maxCopies { return -1 }"],
 ["closureCopyAdmitK3","if bytes > maxBytes - usedBytes { return -1 }","if bytes >= maxBytes - usedBytes { return -1 }"],
 ["closureWipeK3","if identity == -1 { return -1 }","if identity == -1 { return 0 }"],
 ["closureWipeK3","if identity != 1 { return 0 }","if identity != 1 { return 1 }"],
 ["closureWipeK3","if active != 1 { return -1 }","if active != 1 { return 1 }"],
 ["closureWipeK3","if zeroReadback == -1 { return -1 }","if zeroReadback == -1 { return 0 }"],
 ["closureWipeK3","if zeroReadback != 1 { return 0 }","if zeroReadback != 1 { return 1 }"],
 ["closureReleaseK3","if identity == -1 { return -1 }","if identity == -1 { return 0 }"],
 ["closureReleaseK3","if identity != 1 { return 0 }","if identity != 1 { return 1 }"],
 ["closureReleaseK3","if active != 1 { return -1 }","if active != 1 { return 1 }"],
 ["closureReleaseK3","if outstanding != 0 { return -1 }","if outstanding != 0 { return 1 }"],
 ["closureFinishK3","if lifecycle == -1 { return -1 }","if lifecycle == -1 { return 0 }"],
 ["closureFinishK3","if widths == -1 { return -1 }","if widths == -1 { return 0 }"],
 ["closureFinishK3","if trits == -1 { return -1 }","if trits == -1 { return 0 }"],
 ["closureFinishK3","if custody == -1 { return -1 }","if custody == -1 { return 0 }"],
 ["closureFinishK3","if covered != 20 { return 0 }","if covered != 20 { return 1 }"],
 ["closureHistoricalPinK3","if shipped == -1 { return -1 }","if shipped == -1 { return 0 }"],
 ["closureHistoricalPinK3","if normalized == -1 { return -1 }","if normalized == -1 { return 0 }"],
 ["closureHistoricalPinK3","if reproducible == -1 { return -1 }","if reproducible == -1 { return 0 }"],
 ["closureHistoricalPinK3","if addedExports != 2 { return -1 }","if addedExports != 2 { return 1 }"],
];

function killed(check){
 try{check();}catch(error){
  if(error?.code==="ERR_ASSERTION")return true;
  throw error;
 }
 return false;
}

test("targeted host and recompiled Fungi mutants are all killed",{timeout:300000},async t=>{
 hostChecks(await loadHost());
 const source=read(P);
 policyChecks((await compile(source,"behavioural-closure-gate.fungi")).exports);
 const survivors=[];
 let hostKilled=0,policyKilled=0;
 for(const [name,before,after] of hostMutants){
  const mutant=await loadHost([[before,after]]);
  if(killed(()=>hostChecks(mutant)))hostKilled++;
  else survivors.push("host: "+name);
 }
 for(const [name,before,after] of policyMutants){
  const start=source.indexOf("pure flow "+name+"(");
  assert.ok(start>=0,name);
  const next=source.indexOf("\npure flow ",start+1);
  const end=next<0?source.length:next;
  const block=replaceOnce(source.slice(start,end),before,after);
  const mutant=source.slice(0,start)+block+source.slice(end);
  // Compilation failures are errors, not behavioural kills.
  const compiled=await compile(mutant,"behavioural-closure-mutant.fungi");
  if(killed(()=>policyChecks(compiled.exports)))policyKilled++;
  else survivors.push("policy: "+name+": "+before);
 }
 t.diagnostic("host "+hostKilled+"/"+hostMutants.length+"; policy "+policyKilled+"/"+policyMutants.length);
 assert.deepEqual(survivors,[]);
});
