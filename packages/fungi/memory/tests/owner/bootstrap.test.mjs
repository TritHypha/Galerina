import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

// All changed inputs live in separate directories. The live controller and its
// code stay untouched even while another test uses the same installed files.
const names=["access","policy","budget","witness","window","class","overrun","recovery","journal","ledger_file","hex_digest","host_failure_gate","allocation_lifecycle_gate"];
const root=()=>mkdtempSync(join(tmpdir(),"owner-module-"));
const profile=()=>({page:4096,cap:4096,applicable:4096,outside:0,slots:1,measured:1,expires:Date.now()+30000});
const keys="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const good=[1,1,4,4,2,2,1,0,10,10,20,0,1,16,16,12,12,2,2,0,0,1,1,2,1,1,2,0,1,1,2,2,0,1,2,1,0,1,0,1,1,1,1,1,-1,1,0,1,1,2,2,4,1,0,1,1];
const fields=Object.fromEntries(keys.map((k,i)=>[k,good[i]]).filter(([k])=>!k.startsWith("expected")&&
 !["chunk","used","ceiling","active","chunks"].includes(k)));
const acl={grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1,op:0};

function variant(file,bytes,kind){
 switch(kind){
  case "absent":return;
  case "directory":return mkdirSync(file);
  case "short":return writeFileSync(file,bytes.subarray(1),{flag:"wx"});
  case "long":return writeFileSync(file,Buffer.concat([bytes,Buffer.of(0)]),{flag:"wx"});
  case "altered":{
   const altered=Buffer.from(bytes);
   altered[altered.length-1]^=1;
   return writeFileSync(file,altered,{flag:"wx"});
  }
  case "linked":
   writeFileSync(file,bytes,{flag:"wx"});
   return linkSync(file,file+".second");
  case "intact":return writeFileSync(file,bytes,{flag:"wx"});
  default:return assert.fail("unknown control");
 }
}

async function sample(target,kind,missing="",transform=source=>source){
 const dir=root();
 const file=join(dir,"host","owner.mjs");
 mkdirSync(join(dir,"host"));
 mkdirSync(join(dir,"wasm"));
 writeFileSync(file,transform(readFileSync(new URL("../../host/owner.mjs",import.meta.url),"utf8")),{flag:"wx"});
 for(const name of names){
  const tag=name==="hex_digest"?"hex_digest.wasm":name==="allocation_lifecycle_gate"?"allocation_lifecycle_gate.wasm":"owner_"+name+".wasm";
  const bytes=readFileSync(new URL("../../wasm/"+tag,import.meta.url));
  variant(join(dir,"wasm",tag),bytes,name===missing?"absent":name===target?kind:"intact");
 }
 return import(pathToFileURL(file).href);
}

function live(t,api){
 const dir=root(),db=join(dir,"budget"),file=join(dir,"journal");
 const port=api.createAccessPort(db,profile(),0);
 const owner=api.createOwner(file,1,4,2,port);
 t.after(()=>{owner.close();return port.close();});
 const first=port.decide(owner,{...fields,bytes:1},{...acl,...owner.handle()});
 assert.deepEqual([first.exit,first.charge],[1,4096]);
 return {db,file,port,first};
}

test("intact policies can reserve and cancel exactly once through a copied host",async t=>{
 const api=await sample("access","intact");
 const {port,first}=live(t,api);
 assert.equal(port.cancel(first.ticket).exit,1);
 assert.equal(port.cancel(first.ticket).exit,-1);
 return assert.equal(port.inspect().used,0);
});

for(const name of names){
 for(const kind of ["absent","directory","short","long","altered","linked"]){
  test("before provisioning "+name+" "+kind+" withholds without creating storage",async t=>{
   const api=await sample(name,kind);
   const dir=root(),db=join(dir,"ledger"),file=join(dir,"journal");
   const port=api.createAccessPort(db,profile(),0);
   const owner=api.createOwner(file,1,4,2,port);
   t.after(()=>{owner.close();return port.close();});
   const snapshot=port.inspect();
   if(name==="access"&&kind==="altered")t.diagnostic(JSON.stringify({snapshot,files:[db,db+".issuer",file].map(f=>existsSync(f))}));
   assert.deepEqual([snapshot.exit,snapshot.memory],[-1,0]);
   assert.equal(port.decide(owner,{...fields,bytes:1},{...acl,...owner.handle()}).exit,-1);
   assert.equal(owner.consume({...fields,bytes:1}),-1);
   assert.deepEqual([existsSync(db),existsSync(db+".issuer"),existsSync(file)],[false,false,false]);
   assert.equal(Object.isFrozen(snapshot),true);
   for(const result of [port.run({}),port.cancel({}),port.close(),port.inspect(),owner.handle(),owner.anchor()]){
    assert.deepEqual([result.exit,result.policyEvidence,result.reason],[-1,snapshot.policyEvidence,"POLICY"]);
   }
   assert.equal(owner.close(),-1);
   assert.equal(owner.handle().exit,-1);
   assert.equal(owner.anchor().exit,-1);
   return assert.equal(snapshot.policyEvidence,kind==="altered"?-1:0);
  });
 }
 test("failed "+name+" verification cannot fence the live owner or quarantine a pending charge",async t=>{
  const api=await sample(name,"altered");
  const {db,file,port,first}=live(t,{createAccessPort,createOwner});
  const bytes=()=>[db,db+".issuer",file].map(f=>readFileSync(f));
  const initial=bytes();
  const other=api.createAccessPort(db,profile(),1);
  t.after(()=>other.close());
  const attempted=other.inspect();
  const after=port.inspect();
  if(name==="access")t.diagnostic(JSON.stringify({attempted,after}));
  assert.deepEqual([attempted.exit,after.epoch,after.used,after.quarantined],[-1,1,4096,0]);
  assert.deepEqual(bytes(),initial);
  assert.equal(port.cancel(first.ticket).exit,1);
  assert.equal(port.cancel(first.ticket).exit,-1);
  assert.equal(port.inspect().used,0);
  return assert.equal(attempted.policyEvidence,-1);
 });
}

for(const [bad,missing] of [["access","window"],["window","access"],["class","policy"],["policy","class"],["overrun","policy"],["policy","overrun"]]){
 test("a digest conflict remains DENY alongside unavailable evidence for "+missing,async()=>{
  const api=await sample(bad,"altered",missing);
  const db=join(root(),"db");
  const result=api.createAccessPort(db,profile(),0).inspect();
  assert.deepEqual([result.exit,result.memory,result.policyEvidence],[-1,0,-1]);
  return assert.deepEqual([existsSync(db),existsSync(db+".issuer")],[false,false]);
 });
}

for(const [label,expression] of [
 ["stat","lstatSync(path,{bigint:true,throwIfNoEntry:false})"],
 ["open","openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))"],
 ["descriptor","fstatSync(fd,{bigint:true})"],
 ["read","readSync(fd,bytes,0,bytes.length,0)"],
 ["close","const closed=observeHostIO(()=>closeSync(fd));"]
]){
 test("bootstrap "+label+" failure withholds before provisioning",async t=>{
  const dir=root(),host=join(dir,"host"),wasm=join(dir,"wasm");
  mkdirSync(host);mkdirSync(wasm);
  const source=readFileSync(new URL("../../host/owner.mjs",import.meta.url),"utf8");
  assert.ok(source.includes(expression));
  const injected=label==="close"?"(()=>{closeSync(fd);throw Error('injected');})()":"(()=>{throw Error('injected');})()";
  writeFileSync(join(host,"owner.mjs"),source.replace(expression,label==="close"?"const closed=observeHostIO(()=>"+injected+");":injected));
  for(const name of names){
   const tag=name==="hex_digest"?"hex_digest.wasm":name==="allocation_lifecycle_gate"?"allocation_lifecycle_gate.wasm":"owner_"+name+".wasm";
   writeFileSync(join(wasm,tag),readFileSync(new URL("../../wasm/"+tag,import.meta.url)));
  }
  const api=await import(pathToFileURL(join(host,"owner.mjs")).href);
  const db=join(dir,"ledger"),file=join(dir,"journal");
  const port=api.createAccessPort(db,profile(),0);
  const owner=api.createOwner(file,1,4,2,port);
  t.after(()=>{owner.close();return port.close();});
  assert.deepEqual([port.inspect().exit,port.inspect().policyEvidence],[-1,0]);
  assert.equal(owner.consume({...fields,bytes:1}),-1);
  return assert.deepEqual([db,db+".issuer",file].map(f=>existsSync(f)),[false,false,false]);
 });
}
test("ledger creation failure withholds access",()=>{
 const dir=root(),db=join(dir,"missing","ledger");
 const port=createAccessPort(db,profile(),0);
 assert.equal(port.inspect().exit,-1);
 assert.equal(port.run({}).exit,-1);
 assert.equal(existsSync(db),false);
 assert.equal(port.close().exit,-1);
});
test("ledger initialization failure closes the opened connection and withholds",async ()=>{
 const api=await sample("access","intact","",source=>{
  const operation='db.prepare("ATTACH DATABASE ? AS issuer").run(issuer);';
  assert.ok(source.includes(operation));
  return source.replace(operation,'throw Error("injected initialization failure");');
 });
 const dir=root(),db=join(dir,"ledger");
 const port=api.createAccessPort(db,profile(),0);
 assert.equal(port.inspect().exit,-1);
 assert.equal(port.run({}).exit,-1);
 assert.equal(existsSync(db),true);
 // A new connection can acquire the write lock after failed initialization.
 const {DatabaseSync}=await import("node:sqlite");
 const probe=new DatabaseSync(db,{timeout:100});
 probe.exec("BEGIN IMMEDIATE; ROLLBACK;");
 probe.close();
 return assert.equal(port.close().exit,-1);
});
test("ledger observation failure fences the session without issuing a receipt",async ()=>{
 const api=await sample("access","intact","",source=>{
  const operation="const s=totals.get(epoch,cap,slots);";
  assert.ok(source.includes(operation));
  return source.replace(operation,'throw Error("injected observation failure");');
 });
 const dir=root(),db=join(dir,"ledger");
 const port=api.createAccessPort(db,profile(),0);
 assert.equal(port.inspect().exit,-1);
 assert.equal(port.inspect().exit,-1);
 assert.equal(port.run({}).exit,-1);
 assert.equal(port.close(),1);
 assert.equal(port.close(),-1);
 return assert.equal(existsSync(db),true);
});
test("owner provisioning requires a registered current epoch before opening a journal",t=>{
 const dir=root(),db=join(dir,"ledger");
 const port=createAccessPort(db,profile(),0);
 t.after(()=>port.close());
 assert.equal(port.inspect().epoch,1);
 for(const [index,epoch,allocation,generation,authority] of [
  [0,1,4,2,undefined],[1,1,4,2,{}],[2,2,4,2,port],
  [3,1,0,2,port],[4,1,4,2147483647,port]
 ]){
  const file=join(dir,"journal-"+index);
  const owner=createOwner(file,epoch,allocation,generation,authority);
  assert.equal(owner.handle().exit,-1);
  assert.equal(owner.consume({}),-1);
  assert.equal(owner.close(),-1);
  assert.equal(existsSync(file),false);
 }
 return assert.equal(port.inspect().exit,1);
});