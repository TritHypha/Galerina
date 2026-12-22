// Synthetic charges only. No payload, provider or worker.
import {buildOverrun,overrunSource} from "../../wasm/overrun.mjs";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import * as real from "../../host/owner.mjs";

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
const profile=()=>({page:4096,cap:8192,applicable:8192,outside:0,slots:2,measured:1,expires:Date.now()+60000});

function open(t){
 const dir=mkdtempSync(join(tmpdir(),"owner-overrun-"));
 const file=join(dir,"ledger");
 const port=real.createAccessPort(file,profile(),0);
 const journal=join(dir,"journal");
 const owner=real.createOwner(journal,1,4,2,port);
 t.after(()=>{owner.close();return port.close()});
 function request(delta){
  const h=owner.handle();
  return port.decide(owner,{...base,...h,bytes:1,...delta},{...grant,...h});
 }
 return {port,owner,request,journal};
}

function withheld(c,delta,expected){
 const r=c.request(delta);
 assert.deepEqual([r.exit,r.reason,r.memory],[-1,"WITHHELD",expected],JSON.stringify(delta));
 assert.equal(Object.hasOwn(r,"ticket"),false);
 assert.equal(Object.hasOwn(r,"charge"),false);
 return;
}

test("M05 and M08 keep a measured overrun when a separate observation is missing",t=>{
 const c=open(t);
 const handle=c.owner.handle(),state=c.port.inspect(),anchor=c.owner.anchor();
 const excess=[
  {amount:2,tracked:2},
  {bytes:2,amount:2,tracked:-1,maxCopy:1},
  {retainedBytes:3,retainedHandles:-1},
  {retainedHandles:3,maxBytes:0},
  {retainedBytes:3,maxHandles:0},
  {retainedHandles:3,retainedBytes:-1}
 ];
 for(const delta of excess){
  withheld(c,delta,-1);
  for(const key of ["cli","reply","restart"]){
   withheld(c,{...delta,[key]:-128},-1);
   continue;
  }
  withheld(c,{...delta,evidence:0},0);
  withheld(c,{...delta,evidence:2},0);
  continue;
 }
 for(const partial of [{tracked:2},{maxCopy:0},{retainedHandles:-1},{maxBytes:0},{maxHandles:0},{retainedBytes:-1}]){
  withheld(c,partial,0);
  continue;
 }
 assert.deepEqual(c.owner.handle(),handle);
 assert.deepEqual(c.port.inspect(),state);
 assert.deepEqual(c.owner.anchor(),anchor);
 assert.equal(real.verifyJournal(c.journal,anchor),true);
 const good=c.request({bytes:2,amount:2,retainedBytes:2,retainedHandles:2});
 assert.deepEqual([good.exit,good.memory,good.charge],[1,1,4096]);
 assert.equal(c.port.cancel(good.ticket).exit,1);
 assert.equal(c.port.cancel(good.ticket).exit,-1);
 assert.equal(c.port.inspect().used,0);
 return;
});

// The oracle compares each positive limit independently. No subtraction
// or conversion to an unsigned count. Every cell must produce 0 or -1.
test("M05 and M08 overrun evidence agrees at Int32 edges and never grants",async t=>{
 const {wasm,exports:g}=await buildOverrun();
 assert.deepEqual(wasm,(await buildOverrun()).wasm);
 assert.deepEqual(wasm,readFileSync(new URL("../../wasm/owner_overrun.wasm",import.meta.url)));
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)),[]);
 const values=[-2147483648,-1,0,1,2,2147483646,2147483647];
 const over=(count,limit)=>count>limit&&limit>0;
 let cells=0,denied=0,badAllows=0;
 for(const evidence of [-128,-1,0,1,2])
 for(const amount of values)for(const extent of values)for(const maxCopy of values)
 for(const bytes of values)for(const maxBytes of values)
 for(const handles of values)for(const maxHandles of values){
  const excess=over(amount,extent)||over(amount,maxCopy)||over(bytes,maxBytes)||over(handles,maxHandles);
  const expected=evidence===1&&excess?-1:0;
  const actual=g.ownerOverrunK3(amount,extent,maxCopy,bytes,maxBytes,handles,maxHandles,evidence);
  if(actual===1)badAllows++;
  assert.equal(actual,expected);
  cells++;
  denied+=Number(actual===-1);
  continue;
 }
 assert.equal(cells,5*values.length**7);
 assert.equal(badAllows,0);
 t.diagnostic(JSON.stringify({cells,denied,badAllows,traps:0}));
 return;
});

test("M05 and M08 detect missing comparisons, shifted thresholds and changed evidence",async t=>{
 const source=overrunSource();
 const equal=[1,1,1,1,1,1,1,1];
 const checks=[
  ["amount, extent) {","amount, maxCopy) {",[2,1,2,1,1,1,1,1],-1],
  ["amount, maxCopy) {","amount, extent) {",[2,2,1,1,1,1,1,1],-1],
  ["retainedBytes, maxBytes) {","retainedHandles, maxHandles) {",equal.with(3,2),-1],
  ["retainedHandles, maxHandles) {","retainedBytes, maxBytes) {",equal.with(5,2),-1],
  ["amount > ceiling","amount >= ceiling",equal,0],
  ["ceiling < 1","ceiling < 0",equal.with(1,0),0],
  ["evidence != 1","evidence == 1",equal.with(0,2).with(7,0),0],
  ["ambig: { return 0 }","ambig: { return 1 }",equal,0],
  ["deny: { return -1 }","deny: { return 0 }",equal.with(0,2),-1]
 ];
 const control=(await buildOverrun()).exports;
 let caught=0;
 for(const [from,to,row,want] of checks){
  assert.equal(source.split(from).length,2);
  assert.equal(control.ownerOverrunK3(...row),want);
  const changed=(await buildOverrun(source.replace(from,to))).exports;
  assert.notEqual(changed.ownerOverrunK3(...row),want);
  caught++;
  continue;
 }
 assert.equal(caught,checks.length);
 t.diagnostic(JSON.stringify({caught,total:checks.length}));
 return;
});
