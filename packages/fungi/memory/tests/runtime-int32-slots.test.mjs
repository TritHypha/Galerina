import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseProgram,checkTypes,executeFlow} from "../../../../packages-ts/galerina-core-compiler/dist/index.js";

const root=new URL("../../../../packages-ts/galerina-core-compiler/",import.meta.url);
const read=path=>readFileSync(new URL(path,root),"utf8");
function sourceSet(profile){
 if(profile==="A")return ["slide-v2a-logical-model.fungi","slide-v2a-validator.fungi",
  "slide-v2a-cbor-importer.fungi","slide-v2a-runtime.fungi"];
 const testSource=read("tests/slide-v2"+profile.toLowerCase()+"-runtime.test.mjs");
 const list=testSource.match(/const (?:REQUIRED_FILES|FILES) = \[([\s\S]*?)\];/);
 assert.ok(list);
 return [...list[1].matchAll(/"([^"]+\.fungi)"/g)].map(x=>x[1])
  .concat(profile==="D"?["slide-v2d-runtime.fungi"]:[]);
}
for(const profile of ["A","C","D"]){
 test("V2-"+profile+" distinguishes absent slots from all sampled Int32 values",async ()=>{
  const files=sourceSet(profile);
  const source=files.map((file,i)=>read("src/self-hosted/"+file)
   .replace(i===0?/^$/ : /^@version 1\r?\n/,"")).join("\n");
  const parsed=parseProgram(source,"slot-profile.fungi",{requireVersionHeader:true});
  assert.deepEqual(parsed.diagnostics.filter(x=>x.severity==="error"),[]);
  assert.deepEqual(checkTypes(parsed.ast).diagnostics.filter(x=>x.severity==="error"),[]);
  const run=async (name,entries=[])=>{
   const result=await executeFlow(name,new Map(entries),parsed.ast,parsed.flows,
    undefined,undefined,{pureFastPath:false});
   assert.equal(result.audit.result,"ok",JSON.stringify(result.audit));
   return result.value;
  };
  const int=value=>({__tag:"int",value});
  const field=(record,key)=>{
   assert.equal(record.__tag,"record");
   assert.ok(record.fields.has(key));
   return record.fields.get(key).value;
  };
  const emptyName=profile==="A"?"emptySLIDEV2AValueStore":"emptySLIDEV2"+profile+"RuntimeStore";
  const storeName="slideV2"+profile+(profile==="A"?"StoreValue":"RuntimeStoreValue");
  const slotName="slideV2"+profile+"Slot";
  const empty=await run(emptyName);
  const slot=(store,resultId)=>run(slotName,[["store",store],["resultId",int(resultId)]]);
  assert.equal(field(await slot(empty,0),"present"),false);
  for(const value of [-2147483648,-2147483647,-1,0,1,2147483646,2147483647]){
   const args=[["store",empty],["resultId",int(0)],["value",int(value)]];
   if(profile!=="A")args.push(["failureId",int(0)]);
   const stored=await run(storeName,args);
   const present=await slot(stored,0);
   assert.equal(field(present,"present"),true);
   assert.equal(field(present,"value"),value);
   for(const id of [-2147483648,-1,1,48,2147483647]){
    assert.equal(field(await slot(stored,id),"present"),false);
   }
  }
  const boundary=[-2147483648,-2147483647,-65536,-1,0,1,65535,2147483646,2147483647];
  for(const left of boundary)for(const right of boundary){
   const compared=await run("slideV2"+profile+"CompareAtLeast",[["left",int(left)],["right",int(right)]]);
   assert.equal(compared.value,Number(left>=right),JSON.stringify({profile,left,right}));
  }
 });
}