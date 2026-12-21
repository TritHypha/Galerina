import {constants,existsSync,lstatSync,closeSync,fsyncSync,openSync,readFileSync,writeSync,fstatSync} from "node:fs";
import {randomBytes,createHash} from "node:crypto";
import {isProxy} from "node:util/types";
import {DatabaseSync} from "node:sqlite";
import {isAbsolute} from "node:path";
import {spawnSync} from "node:child_process";
import {release} from "node:os";
const code=readFileSync(new URL("../wasm/owner_policy.wasm",import.meta.url));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
if(hash(code)!=="e78dd7a6eba9e0faf04ff118543785c42b3c3bdc4a3b84e81e7085ed33619da4")throw Error("owner policy pin");
const program=new WebAssembly.Module(code);
if(WebAssembly.Module.imports(program).length)throw Error("ambient imports");
const gate=new WebAssembly.Instance(program).exports;
const origin="0".repeat(64);
const names="owner expectedOwner allocation expectedAllocation generation expectedGeneration classToken consumed chunk used ceiling active chunks childMem parentMem fuel parentFuel steps parentSteps cancel worker cleanupDone wipeTick releaseTick tracked amount maxCopy stuckBytes retainedBytes retainedHandles maxBytes maxHandles leases nowTick deadline restart resetRef eraseProven aliasExpired consumedCount consumedLimit quarantineBytes quarantineLimit pureToken clockClass declared hi lo sign index length limit cli op reply evidence".split(" ");
const integer=v=>Number.isSafeInteger(v)&&v>=-2147483648&&v<=2147483647;
const equal=(a,b)=>Number(a===b);
const MAX=4096;
const check=x=>{if(!x)throw Error("owner policy withheld");};

function snapshot(input,keys){
 check(input&&typeof input==="object"&&!isProxy(input)&&Object.getPrototypeOf(input)===Object.prototype&&
  Reflect.ownKeys(input).length===keys.length);
 return keys.map(k=>{
  const d=Object.getOwnPropertyDescriptor(input,k);
  check(d?.enumerable&&Object.hasOwn(d,"value")&&integer(d.value));return d.value;
 });
}

export function verifyJournal(path,anchor){
 const fd=openSync(path,"r");let raw;
 try{
  const st=fstatSync(fd);
  check(st.isFile()&&st.size<=MAX*512);
  raw=readFileSync(fd,"utf8");
 }finally{closeSync(fd);}
 let prior=0,tail=origin;
 const lines=raw.split("\n");
 check(lines.pop()===""&&lines.length<=MAX);
 for(const line of lines){
  const row=JSON.parse(line),{digest,...body}=row;
  const {sequence,verdict,previous}=body;
  snapshotWithoutLinks(body);
  check(JSON.stringify(row)===line&&gate.admitRefusalRecordK3(prior,sequence,verdict,
   equal(previous,tail),equal(digest,hash(JSON.stringify(body))),1)===1);
  tail=digest;prior=sequence;
 }
 check(anchor.digest===tail&&anchor.count===prior);
 return true;
}
function snapshotWithoutLinks({previous,...data}){
 snapshot(data,["sequence","ownerEpoch","allocId","expectedGen","observedGen","observedEpoch","observedId","classToken","consumed","verdict"]);
}

const accessPin="8daaad7cdb1aaeaecae4f9792afd7a32619c72e2397073162de14bf06ad0026a";
function loadAccess(bytes) {
 if(hash(bytes)!==accessPin || !WebAssembly.validate(bytes))return {ready:false};
 const module=new WebAssembly.Module(bytes);
 if(WebAssembly.Module.imports(module).length!==0)return {ready:false};
 return {ready:true,gate:new WebAssembly.Instance(module).exports};
}
const access=loadAccess(readFileSync(new URL("../wasm/owner_access.wasm",import.meta.url)));

// Only the composing host has this port. It supplies fresh facts for one
// synchronous operation. The handle and its public consumer cannot issue grants.
const accessPorts=new WeakMap();
const facts=["owner","allocation","generation","op","grant","complete","current","authoritative","applicable","effectAuth"];
const withheld=Object.freeze({entitlement:0,permission:0,memory:0,exit:-1,reason:"UNVERIFIED"});

export function createAccessPort(file,profile,previous) {
 const ledger=openLedger(file,profile,previous);
 const endpoints=new WeakMap();
 const port=Object.freeze({
  inspect:ledger.inspect,
  cancel:ledger.cancel,
  run:ledger.run,
  close:ledger.close,
  decide(owner,request,evidence) {
   if(!endpoints.has(owner))return withheld;
   return endpoints.get(owner)(request,evidence,ledger);
  }
 });
 accessPorts.set(port,endpoints);
 return port;
}

function readEvidence(input,o) {
 if(!input || typeof input!=="object" || isProxy(input) ||
    Object.getPrototypeOf(input)!==Object.prototype || Reflect.ownKeys(input).length!==facts.length)return [];
 const values=facts.map(key=>Object.getOwnPropertyDescriptor(input,key));
 if(!values.every(d=>d?.enumerable===true && Object.hasOwn(d,"value") &&
     integer(d.value) && !Object.is(d.value,-0)))return [];
 const [owner,allocation,generation,op,...tokens]=values.map(d=>d.value);
 if(owner!==o.owner || allocation!==o.allocation || generation!==o.generation || op!==o.op)return [];
 return tokens;
}

// An owner issues a single allocation and advances its generation on consumption.
// A new owner needs a new file and a fresh externally issued epoch.
export function createOwner(path,epoch,allocId,initialGeneration,port){
 check([epoch,allocId,initialGeneration].every(x=>integer(x)&&x>0)&&initialGeneration<=2147483646);
 const fd=openSync(path,"ax+",0o600);
 let generation=initialGeneration,count=0,tail=origin,failed=false,closed=false;
 const fields=[...names.filter(x=>!["expectedOwner","expectedAllocation","expectedGeneration",
  "chunk","used","ceiling","active","chunks"].includes(x)),"bytes"];
 function record(o){
  try{
   check(count<MAX);
   const body={sequence:count+1,ownerEpoch:epoch,allocId,expectedGen:generation,
    observedGen:o.generation,observedEpoch:o.owner,observedId:o.allocation,
    classToken:o.classToken,consumed:o.consumed,verdict:-1,previous:tail};
   const digest=hash(JSON.stringify(body)),b=Buffer.from(JSON.stringify({...body,digest})+"\n");
   check(b.length<=512&&writeSync(fd,b)===b.length);
   fsyncSync(fd);
   check(gate.admitRefusalRecordK3(count,body.sequence,body.verdict,equal(tail,body.previous),
     equal(digest,hash(JSON.stringify(body))),1)===1);
   count++;tail=digest;
   verifyJournal(path,{count,digest:tail});
  }catch(e){failed=true;throw e;}
 }
 function decide(request,evidence,ledger){
  if(closed||failed||!access.ready)return withheld;
  if(!request||typeof request!=="object"||isProxy(request)||Object.getPrototypeOf(request)!==Object.prototype
    ||Reflect.ownKeys(request).length!==fields.length)return withheld;
  const entries=fields.map(k=>Object.getOwnPropertyDescriptor(request,k));
  if(!entries.every(d=>d?.enumerable===true&&Object.hasOwn(d,"value")&&integer(d.value)&&!Object.is(d.value,-0)))return withheld;
  const values=entries.map(d=>d.value);
  const o=Object.fromEntries(fields.map((x,i)=>[x,values[i]]));
  o.expectedOwner=epoch;o.expectedAllocation=allocId;o.expectedGeneration=generation;
  if(gate.refusedReuseK3(o.owner,o.allocation,generation,o.generation,o.classToken,o.consumed)===-1||
     o.owner!==epoch||o.allocation!==allocId){
   record(o);
   return Object.freeze({...withheld,memory:-1,reason:"IDENTITY"});
  }
  const tokens=readEvidence(evidence,o);
  if(tokens.length!==6)return withheld;
  const entitlement=access.gate.memoryEntitlementK3(...tokens.slice(0,5));
  const permission=access.gate.k3AclEvaluate(...tokens);
  if(permission!==1||entitlement!==1||!ledger)return Object.freeze({...withheld,entitlement,permission});
  // Journal readback precedes the debit. A failed check cannot issue a ticket.
  failed=true;
  verifyJournal(path,{count,digest:tail});
  const ticket=ledger.reserve(o,figures=>{
   const inputs={...o,...figures};
   const memory=gate.ownerAdmissionK3(...names.map(k=>inputs[k]));
   if(access.gate.memoryEffectExitK3(...tokens,memory)!==1)return memory===-1?-1:0;
   return 1;
  },()=>!closed&&!failed&&generation===o.generation+1);
  failed=false;
  if(ticket.exit!==1)return Object.freeze({...ticket,entitlement,permission});
  generation++;
  return Object.freeze({...ticket,entitlement,permission,ticket});
 }
 const owner=Object.freeze({
  handle(){check(!closed&&!failed);return {owner:epoch,allocation:allocId,generation};},
  consume(request){
   // Legacy entry retains its malformed-handle rejection and cannot reserve.
   snapshot(request,fields);
   return decide(request,{}).exit;
  },
  anchor(){check(!failed);return {count,digest:tail};},
  close(){if(!closed){closed=true;closeSync(fd);}}
 });
 if(accessPorts.has(port))accessPorts.get(port).set(owner,decide);
 return owner;
}

// Private storage adapter. Only the controller opens this file in its protected
// directory. Workers get neither the path nor the port. No RPC or payload input.

const budgetPin="c01e1ffe86b9ee1b1955aca5215cdcb366104cf74ec5fea6557d3be1d231dac8";
const workerPin="464e0bc3539132d931c1ea657c576ce2bc09d50b8f2404572da9d60a30c3d4ed";
const sourcePin="59bc89fd4131431fa2d03ae399e26606a064060030b6c91b640f4a893c10c747";

const i32=x=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=0&&x<=2147483647;
const refuse=(reason,cleanup="NONE",memory=0)=>Object.freeze({exit:-1,memory,reason,cleanup});
const unknown=refuse("UNVERIFIED");
const inactive=Object.freeze({inspect:()=>unknown,reserve:()=>unknown,run:()=>unknown,
 cancel:()=>unknown,close:()=>unknown});

function loadPolicy() {
 const bytes=readFileSync(new URL("../wasm/owner_budget.wasm",import.meta.url));
 if(hash(bytes)!==budgetPin||!WebAssembly.validate(bytes))return {ready:false};
 const mod=new WebAssembly.Module(bytes);
 if(WebAssembly.Module.imports(mod).length!==0)return {ready:false};
 return {ready:true,gate:new WebAssembly.Instance(mod).exports};
}
const policy=loadPolicy();
const profileKeys=["page","cap","applicable","outside","slots","measured","expires"];
function profileValues(input) {
 if(!input||typeof input!=="object"||isProxy(input)||Object.getPrototypeOf(input)!==Object.prototype
    ||Reflect.ownKeys(input).length!==profileKeys.length)return [];
 const entries=profileKeys.map(k=>Object.getOwnPropertyDescriptor(input,k));
 if(!entries.every(d=>d?.enumerable===true&&Object.hasOwn(d,"value")&&Number.isSafeInteger(d.value)))return [];
 const values=entries.map(d=>d.value);
 if(!values.slice(0,6).every(i32))return [];
 return values;
}

function openWorker(path) {
 if(process.platform!=="linux"||process.arch!=="x64"||release()!=="6.18.58.1-microsoft-standard-WSL2"
    ||typeof path!=="string"||!isAbsolute(path)||!existsSync(path))return -1;
 const src=readFileSync(new URL("../../core/memory-envelope/native/owner_worker.rs",import.meta.url));
 if(hash(src)!==sourcePin||!lstatSync(path).isFile())return -1;
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 const st=fstatSync(fd);
 if(st.isFile()&&st.uid===process.getuid()&&st.nlink===1&&(st.mode&0o7777)===0o500
    &&st.size>0&&st.size<=4194304&&hash(readFileSync(fd))===workerPin)return fd;
 closeSync(fd);
 return -1;
}

const schema=`
 CREATE TABLE controller(id INTEGER PRIMARY KEY CHECK(id=1), epoch INTEGER CHECK(typeof(epoch)='integer'),
   cap INTEGER CHECK(typeof(cap)='integer'), slots INTEGER CHECK(typeof(slots)='integer')) STRICT;
 CREATE TABLE charges(epoch INTEGER CHECK(typeof(epoch)='integer'), allocation INTEGER CHECK(typeof(allocation)='integer'), generation INTEGER CHECK(typeof(generation)='integer'),
   bytes INTEGER CHECK(typeof(bytes)='integer') CHECK(bytes BETWEEN 1 AND 67108864),
   cost INTEGER CHECK(typeof(cost)='integer') CHECK(cost BETWEEN 4096 AND 67108864 AND cost%4096=0),
   state INTEGER CHECK(typeof(state)='integer') CHECK(state BETWEEN 1 AND 5),
   PRIMARY KEY(epoch,allocation,generation)) STRICT;
 CREATE VIEW totals AS SELECT sum(cost) AS used, sum(n) AS active FROM
   (SELECT 0 AS cost,0 AS n UNION ALL SELECT cost,1 FROM charges WHERE state<>5);`;

// One boot per epoch. Reopening needs the prior epoch and never creates a
// missing store. A replacement boot fences the prior controller atomically.
function openLedger(file,profile,previous) {
 const values=profileValues(profile);
 if(!policy.ready||values.length!==7||!i32(previous)||previous>=2147483646
    ||typeof file!=="string"||!isAbsolute(file))return inactive;
 const [page,cap,applicable,outside,slots,measured,expires]=values;
 const {gate}=policy;
 const now=Date.now();
 if(expires<=now||expires-now>60000||gate.ownerProfileK3(page,cap,applicable,outside,slots,measured)!==1)return inactive;
 if(previous===0){
  if(existsSync(file))return inactive;
  closeSync(openSync(file,"wx",0o600));
 }
 if(!existsSync(file))return inactive;
 const info=lstatSync(file);
 if(!info.isFile()||info.nlink!==1||info.size>4194304||previous>0&&info.size===0)return inactive;
 if(process.platform==="linux"&&(info.uid!==process.getuid()||(info.mode&0o777)!==0o600))return inactive;
 const db=new DatabaseSync(file,{timeout:2000,enableDoubleQuotedStringLiterals:false,allowExtension:false});
 db.exec("PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;");
 if(previous===0){
  db.exec(schema);
  db.prepare("INSERT INTO controller VALUES(1,0,?,?)").run(cap,slots);
 }
 const epoch=previous+1;
 const fenced=db.prepare("UPDATE controller SET epoch=? WHERE id=1 AND epoch=? AND cap=? AND slots=?")
  .run(epoch,previous,cap,slots);
 if(fenced.changes!==1){
  db.exec("ROLLBACK");
  db.close();
  return inactive;
 }
 db.exec("UPDATE charges SET state=4 WHERE state IN (1,2,3); COMMIT;");
 const totals=db.prepare(`SELECT used,active,(SELECT count(*) FROM charges) AS issued,
  (SELECT count(*) FROM charges WHERE state=4) AS quarantined
  FROM totals,controller WHERE id=1 AND epoch=? AND cap=? AND slots=?`);
 const insert=db.prepare(`INSERT INTO charges SELECT ?,?,?,?,?,1 FROM controller,totals
  WHERE id=1 AND epoch=? AND cap=? AND slots=? AND used=? AND active=?
  AND (SELECT count(*) FROM charges)<4096 ON CONFLICT(epoch,allocation,generation) DO NOTHING`);
 const change=db.prepare(`UPDATE charges SET state=? WHERE epoch=? AND allocation=? AND generation=?
  AND bytes=? AND cost=? AND state=? AND epoch=(SELECT epoch FROM controller WHERE id=1)`);
 const tickets=new WeakMap();
 let closed=false;
 const fresh=()=>Date.now()>=now&&Date.now()<expires;
 function inspect(){
  if(closed)return unknown;
  const s=totals.get(epoch,cap,slots);
  if(!s||!Object.values(s).every(i32)||s.issued>4096||s.active>slots||s.used>cap
     ||s.used%page!==0||s.active*page>s.used||s.quarantined>s.active)return unknown;
  return Object.freeze({...s,epoch,exit:1});
 }
 // Synchronous policy evaluation followed by a conditional insert. Changed
 // totals or epoch invalidate the quote. Only a durable insert issues a ticket.
 function reserve(o,assess,current) {
  if(!i32(o.bytes)||o.bytes<1||o.bytes>2147479552||o.owner!==epoch||!fresh())return unknown;
  const s=inspect();
  if(s.exit!==1||s.issued>=4096)return unknown;
  const chunk=gate.ownerPageCharge(o.bytes,page);
  const debit=gate.ownerDebitK3(o.bytes,page,s.used,cap,s.active,slots,measured);
  const memory=assess({chunk,used:s.used,ceiling:cap,active:s.active,chunks:slots});
  if(memory!==1||debit!==1||!fresh())return refuse("WITHHELD","NONE",gate.k3MemAnd(memory,debit));
  const id=[epoch,o.allocation,o.generation,o.bytes,chunk];
  if(insert.run(...id,epoch,cap,slots,s.used,s.active).changes!==1)return refuse("CONFLICT","NONE",-1);
  const ticket=Object.freeze({exit:1,memory:1,reason:"RESERVED",cleanup:"PENDING",charge:chunk});
  tickets.set(ticket,{id,args:[...id,s.used,cap,s.active,slots,measured],op:o.op,current});
  return ticket;
 }
 function transition(id,from,to) {
  if(closed)return false;
  return change.run(to,...id,from).changes===1;
 }
 function cancel(ticket){
  if(closed||!tickets.has(ticket))return unknown;
  const {id}=tickets.get(ticket);
  // Only state 1 is unissued. There is no native handle to release.
  if(gate.ownerRefundExit(1,1,1,0,0,1,1)!==1||!transition(id,1,5))return refuse("STALE","HELD",-1);
  tickets.delete(ticket);
  return Object.freeze({exit:1,reason:"UNISSUED",cleanup:"RELEASED"});
 }
 function quarantine(id,state,reason) {
  if(!transition(id,state,4))return refuse("FENCED","HELD");
  return refuse(reason,"QUARANTINED");
 }
 function run(ticket,path,evidence){
  if(closed||!tickets.has(ticket)||!fresh())return unknown;
  const {id,args,op,current}=tickets.get(ticket);
  const [owner,allocation,generation]=id;
  const tokens=readEvidence(evidence,{owner,allocation,generation,op});
  if(!current()||tokens.length!==6||access.gate.memoryEffectExitK3(...tokens,1)!==1)
   return refuse("AUTHORITY","PENDING");
  const fd=openWorker(path);
  if(fd<0)return refuse("PLATFORM","PENDING");
  const quote=[...args,randomBytes(16).toString("hex")].map(String);
  if(!fresh()||!transition(id,1,2)){
   closeSync(fd);
   return refuse("WITHHELD","HELD");
  }
  tickets.delete(ticket);
  // Execute the exact descriptor checked above. No input stream, payload,
  // inherited environment or caller-provided command. No signal recovery.
  const result=spawnSync("/proc/self/fd/3",quote,{env:{},stdio:["ignore","pipe","pipe",fd],
   timeout:5000,killSignal:"SIGKILL",maxBuffer:512,encoding:"utf8"});
  closeSync(fd);
  if(result.error||result.status!==0||result.signal||result.stderr!=="")return quarantine(id,2,"WORKER");
  const key=quote.join(" ");
  if(result.stdout!=="BACKED "+key+"\nCLEANED "+key+"\n")return quarantine(id,2,"RECEIPT");
  if(!fresh()||!transition(id,2,3))return quarantine(id,2,"STALE");
  if(gate.ownerRefundExit(3,1,0,1,1,1,1)!==1||!transition(id,3,5))return quarantine(id,3,"CLEANUP");
  return Object.freeze({exit:1,memory:1,reason:"BACKED",cleanup:"RELEASED"});
 }
 function close(){
  if(closed)return -1;
  closed=true;
  db.close();
  return 1;
 }
 return Object.freeze({inspect,reserve,cancel,run,close});
}
