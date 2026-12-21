import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createOwner,createAccessPort,verifyJournal} from "../../host/owner.mjs";
import {buildWitness,witnessSource} from "../../wasm/witness.mjs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";

const page=4096,full=67108864;
const path=()=>mkdtempSync(join(tmpdir(),"page-budget-"));
const profile=changes=>({page,cap:full,applicable:full,outside:0,slots:2,measured:1,expires:Date.now()+30000,...changes});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

const hash=text=>createHash("sha256").update(text).digest("hex");
function issue(t) {
 const file=join(path(),"refusals"),db=join(path(),"protected.db");
 const port=createAccessPort(db,profile(),0);
 const a=createOwner(file,1,1,1,port);
 const request={...fields,...a.handle(),bytes:1};
 const facts={...acl,...a.handle()};
 const stale={...request,generation:2};
 assert.equal(a.consume(stale),-1);
 const prior=a.anchor();
 assert.equal(verifyJournal(file,prior),true);
 const first=readFileSync(file,"utf8");
 assert.equal(a.consume({...stale,generation:3}),-1);
 const latest=a.anchor();
 assert.deepEqual([latest.count,prior.count],[2,1]);
 assert.equal(verifyJournal(file,latest),true);
 t.after(()=>{a.close();return port.close();});
 return {db,file,port,a,request,facts,prior,first,latest,text:readFileSync(file,"utf8")};
}
function rewrite(text) {
 let previous="0".repeat(64);
 const lines=text.trimEnd().split("\n");
 const output=lines.map(line=>{
  const {digest,...body}=JSON.parse(line);
  body.observedGen+=20;
  body.previous=previous;
  previous=hash(JSON.stringify(body));
  return JSON.stringify({...body,digest:previous});
 });
 return {text:output.join("\n")+"\n",anchor:{count:lines.length,digest:previous}};
}

test("externally witnessed refusal log rejects forged tails, rollback, loss and reordering on restart",t=>{
 for(const kind of ["replacement","rewrite","prior","truncated","reverse","lost","same bytes"]){
  const {file,a,db,port,prior,first,request,facts,text,latest}=issue(t);
  const fresh=rewrite(text);
  const lines=text.trimEnd().split("\n");
  const changes={
   replacement:()=>writeFileSync(file,first),rewrite:()=>writeFileSync(file,fresh.text),
   prior:()=>writeFileSync(file,first),truncated:()=>writeFileSync(file,text.slice(0,-1)),
   reverse:()=>writeFileSync(file,lines.reverse().join("\n")+"\n"),
   lost:()=>renameSync(file,file+".away"),
   "same bytes":()=>{renameSync(file,file+".away");return writeFileSync(file,text,{flag:"wx"});}
  };
  changes[kind]();
  for(const value of [latest,prior,{...prior},fresh.anchor])assert.throws(()=>verifyJournal(file,value));
  const result=port.decide(a,request,facts);
  assert.equal(result.exit,-1,kind);
  assert.equal(result.reason,"JOURNAL",kind);
  assert.equal(port.inspect().issued,0);
  const reopened=createAccessPort(db,profile(),1);
  assert.equal(reopened.inspect().exit,-1,kind);
  reopened.close();
 }
});

test("missing issuer or a rolled back ledger cannot issue the same epoch twice",t=>{
 const {db,port,file,a,request,facts,latest}=issue(t);
 assert.throws(()=>verifyJournal(file,{...latest}));
 assert.equal(port.close(),1);
 const snapshot=readFileSync(db);
 const next=createAccessPort(db,profile(),1);
 assert.equal(next.inspect().epoch,2);
 assert.equal(next.close(),1);
 writeFileSync(db,snapshot);
 for(const previous of [0,1,2]){
  assert.equal(createAccessPort(db,profile(),previous).inspect().exit,-1);
 }
 assert.equal(port.decide(a,request,facts).exit,-1);
 renameSync(db+".issuer",db+".issuer.away");
 for(const previous of [0,1,2])assert.equal(createAccessPort(db,profile(),previous).inspect().exit,-1);
});

test("a tampered journal invalidates existing tickets and legacy routes never issue a debit",t=>{
 const {port,file,a,request,facts}=issue(t);
 const r=port.decide(a,request,facts);
 assert.equal(r.exit,1);
 writeFileSync(file,"");
 assert.equal(port.run(r.ticket,"ignored",facts).reason,"AUTHORITY");
 assert.equal(port.inspect().used,page);
 assert.equal(port.cancel(r.ticket).exit,1);
 const bypass=createOwner(join(path(),"public"),1,1,1);
 assert.equal(bypass.consume(request,facts),-1);
 assert.equal(port.decide(bypass,request,facts).exit,-1);
 assert.equal(createAccessPort().decide(a,request,facts).exit,-1);
 assert.equal(port.inspect().issued,1);
 bypass.close();
});

test("exhaustive witness domain, epoch exhaustion and adversarial mutants",async t=>{
 const bytes=await buildWitness();
 assert.deepEqual(bytes,readFileSync(new URL("../../wasm/owner_witness.wasm",import.meta.url)));
 const g=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const choices=[1,0,-1,-128,-2,2,2147483647,-2147483648];
 let cells=0,allows=0;
 for(const active of choices)for(const bound of choices)for(const length of choices)
 for(const tail of choices)for(const contents of choices){
  const facts=[bound,length,tail,contents];
  const expected=facts.includes(-1)?-1:active===1&&facts.every(x=>x===1)?1:0;
  const got=g.ownerWitnessK3(active,...facts);
  assert.equal(got,expected);
  assert.equal(g.ownerWitnessExit(got),expected===1?1:-1);
  if(got===1)allows++;
  cells++;
 }
 assert.deepEqual([cells,allows],[32768,1]);
 const epochs=[...choices,2147483645,2147483646];
 for(const observed of epochs)for(const latest of epochs)for(const known of choices){
  const expected=known!==1||latest<0?0:observed!==latest||latest>=2147483646?-1:1;
  assert.equal(g.ownerEpochK3(observed,latest,known),expected);
 }
 const source=witnessSource();
 const controls=[
  ["observed != latest","observed == latest","ownerEpochK3",[0,1,1]],
  ["latest >= 2147483646","latest > 2147483646","ownerEpochK3",[2147483646,2147483646,1]],
  ["if count != 1","if count == -1","ownerWitnessK3",[1,1,0,1,1]],
  ["if link != 1","if link == -1","ownerWitnessK3",[1,1,1,0,1]],
  ["if content != 1","if content == -1","ownerWitnessK3",[1,1,1,1,0]],
  ["_ => return -1","_ => return 1","ownerWitnessExit",[0]]
 ];
 for(const [old,replacement,key,args] of controls){
  assert.equal(source.split(old).length,2);
  const mutant=await compile(source.replace(old,replacement),"owner-witness.fungi");
  assert.notEqual(mutant.exports[key](...args),g[key](...args));
 }
 t.diagnostic(JSON.stringify({cells,allows,epochs:800,badAllows:0,traps:0,caught:controls.length}));
});
