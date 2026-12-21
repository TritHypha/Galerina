import {closeSync,fsyncSync,openSync,readFileSync,writeSync,fstatSync} from "node:fs";
import {createHash} from "node:crypto";
import {isProxy} from "node:util/types";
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

// An owner issues a single allocation and advances its generation on consumption.
// A new owner needs a new file and a fresh externally issued epoch.
export function createOwner(path,epoch,allocId,initialGeneration){
 check([epoch,allocId,initialGeneration].every(x=>integer(x)&&x>0)&&initialGeneration<=2147483646);
 const fd=openSync(path,"ax+",0o600);
 let generation=initialGeneration,count=0,tail=origin,failed=false,closed=false;
 const fields=names.filter(x=>!["expectedOwner","expectedAllocation","expectedGeneration"].includes(x));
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
 return Object.freeze({
  handle(){check(!closed&&!failed);return {owner:epoch,allocation:allocId,generation};},
  consume(request){
   check(!closed&&!failed);
   const values=snapshot(request,fields);
   const o=Object.fromEntries(fields.map((x,i)=>[x,values[i]]));
   o.expectedOwner=epoch;o.expectedAllocation=allocId;o.expectedGeneration=generation;
   const verdict=gate.ownerAdmissionK3(...names.map(k=>o[k]));
   if(gate.refusedReuseK3(o.owner,o.allocation,generation,o.generation,o.classToken,o.consumed)===-1||
      o.owner!==epoch||o.allocation!==allocId){record(o);return -1;}
   if(verdict===1){
    try{verifyJournal(path,{count,digest:tail});}catch(e){failed=true;throw e;}
    generation++;
   }
   return verdict;
  },
  anchor(){check(!failed);return {count,digest:tail};},
  close(){if(!closed){closed=true;closeSync(fd);}}
 });
}
