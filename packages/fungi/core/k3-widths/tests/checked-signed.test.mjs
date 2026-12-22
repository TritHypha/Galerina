// Test inputs are original i32 carriers. Neither the reference nor the
// harness narrows them before the compiled Fungi flow observes them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const file=name=>new URL("../src/"+name+".fungi",import.meta.url);
const root=fileURLToPath(new URL("../../../../../",import.meta.url));
const src=readFileSync(file("checked-signed"),"utf8").replaceAll("\r\n","\n");
const widths=[8,16,32];
const min=-2147483648,max=2147483647;
const points=[min,min+1,-32769,-32768,-32767,-129,-128,-127,-1,0,1,126,127,128,32766,32767,32768,max];
const wires=[min,-129,-128,-2,-1,0,1,2,127,128,255,max];
const destinations=[0,8,16,24,32,64];
const ranges=[[min,max],[-32768,32767],[-129,127],[-128,127],[-128,128],[-1,1],[0,0],[1,0],[100,200]];
const build=body=>compile(body,"checked-signed.fungi");
const first=await build(src);
const f=first.exports;

// The reference tests exact representability with arbitrary-precision integers.
function fits(width,value){
 const exact=BigInt(value);
 return BigInt.asIntN(width,exact)===exact;
}
function evidence(current,violation,unsupported){
 if(violation||![1,-128].includes(current))return -1;
 if(unsupported||current===-128)return -128;
 return 1;
}
function store(width,v,dst,lo,hi,current){
 const unknown=!widths.includes(dst);
 const invalid=!fits(width,v)||v<lo||v>hi||
  (!unknown&&(!fits(dst,lo)||!fits(dst,hi)));
 return evidence(current,invalid,unknown);
}
function negate(width,v,current){
 return evidence(current,!fits(width,v)||!fits(width,-v),false);
}
function result(proof,complete,authority){
 if(proof===1&&complete===1&&authority===1)return 1;
 return -1;
}

test("both Fungi sources pass strict exits and the standalone build is repeatable",async()=>{
 for(const name of ["typed-boundary-review","checked-signed"]){
  const r=spawnSync(process.execPath,["galerina.mjs","check",fileURLToPath(file(name)),"--strict-types","--strict-governance"],
    {cwd:root,timeout:30000,maxBuffer:131072,encoding:"utf8"});
  assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(r.stdout,/0 errors, 0 governance warnings/);
  assert.doesNotMatch(r.stderr+r.stdout,/Unsupported executable bodies withheld/);
  continue;
 }
 const again=await build(src);
 assert.deepEqual(first.wasm,again.wasm);
 assert.deepEqual(first.wat,again.wat);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(first.wasm)),[]);
 console.log("checked-signed wasm",sha(first.wasm));
 return;
});

test("exact source width, both range endpoints and signed minimum before use",()=>{
 let comparisons=0;
 for(const width of widths){
  const valueProof=f["widthStore"+width],negation=f["widthNegate"+width];
  for(let v=-32769;v<=32768;v++){
   assert.equal(valueProof(v,32,min,max,1),store(width,v,32,min,max,1));
   assert.equal(negation(v,1),negate(width,v,1));
   comparisons+=2;
   continue;
  }
  for(const v of points)for(const current of wires){
   assert.equal(negation(v,current),negate(width,v,current));
   comparisons++;
   for(const dst of destinations)for(const [lo,hi] of ranges){
    assert.equal(valueProof(v,dst,lo,hi,current),store(width,v,dst,lo,hi,current));
    comparisons++;
    continue;
   }
   continue;
  }
  continue;
 }
 assert.equal(comparisons,428868);
 console.log("native signed evidence comparisons",comparisons);
 return;
});

test("typed results stay separate from data and the exit rechecks this request",()=>{
 let cases=0,allows=0;
 for(const width of widths){
  const write=f["widthStore"+width+"Exit"],neg=f["widthNegate"+width+"Exit"];
  for(const input of wires)for(const complete of wires)for(const authority of wires){
   for(const v of points){
    const expected=result(negate(width,v,input),complete,authority);
    assert.equal(neg(v,input,complete,authority),expected);
    cases++;
    allows+=Number(expected===1);
    for(const dst of destinations){
     const want=result(store(width,v,dst,-128,127,input),complete,authority);
     assert.equal(write(v,dst,-128,127,input,complete,authority),want);
     cases++;
     allows+=Number(want===1);
     continue;
    }
    continue;
   }
   continue;
  }
  // The number -128 fits a signed byte. Wire -128 is UNKNOWN.
  assert.equal(write(-128,8,-128,127,1,1,1),1);
  assert.equal(write(-128,8,-128,127,-128,1,1),-1);
  assert.equal(write(-128,8,-128,127,0,1,1),-1);
  continue;
 }
 assert.equal(cases,653184);
 assert.equal(allows,98);
 console.log("native signed exits",cases,"positive",allows);
 return;
});

test("unknown logical widths preserve a separate denial and never grant",async()=>{
 const prior=readFileSync(file("typed-boundary-review"),"utf8").replaceAll("\r\n","\n");
 const {exports:gate}=await compile(prior,"typed-boundary-review.fungi");
 let rows=0;
 for(const w of [min,-128,-1,0,7,15,31,64,max])for(const tag of [0,10,20])for(const fresh of [-1,0,1]){
  for(const value of points){
   const got=gate.reviewNegate(tag,w,value,fresh);
   assert.equal(got,tag===20||fresh===-1?-1:0);
   assert.equal(gate.reviewExit(got,1,1),-1);
   rows++;
   continue;
  }
  continue;
 }
 assert.equal(rows,1458);
 console.log("unsupported width comparisons",rows);
 return;
});

test("changed guards must compile and give the wrong value on an explicit witness",async()=>{
 const controls=[
  ["value < -128 || value > 127","value < -129 || value > 127","widthStore8Exit",[-129,32,min,max,1,1,1]],
  ["value < -32768 || value > 32767","value < -32768 || value > 32768","widthStore16Exit",[32768,32,min,max,1,1,1]],
  ["value < -127 ||","value < -128 ||","widthNegate8Exit",[-128,1,1,1]],
  ["value < -32767 ||","value < -32768 ||","widthNegate16Exit",[-32768,1,1,1]],
  ["value < -2147483647","value > 2147483647","widthNegate32Exit",[min,1,1,1]],
  ["low < -128 ||","low < -129 ||","widthStore32Exit",[0,8,-129,127,1,1,1]],
  ["high > 32767","high > 32768","widthStore32Exit",[0,16,0,32768,1,1,1]],
  ["if shape == 1","if shape != -1","widthStore16Exit",[0,64,-1,1,1,1,1]],
  ["if wire == -128","if wire == 1","widthStore8Exit",[0,8,-1,1,1,1,1]],
  ["check(widthProof(completeWire))","check(widthProof(authorityWire))","widthStore8Exit",[0,8,-1,1,1,-128,1]],
  ["check(widthProof(authorityWire))","check(widthProof(completeWire))","widthNegate16Exit",[0,1,1,-1]]
 ];
 for(const [before,after,fn,args] of controls){
  assert.equal(src.split(before).length,2,before);
  const mutant=await build(src.replace(before,after));
  assert.notDeepEqual(mutant.wasm,first.wasm);
  assert.equal(typeof mutant.exports[fn],"function");
  const want=before==="if wire == -128"?1:-1;
  assert.equal(f[fn](...args),want,fn);
  assert.equal(mutant.exports[fn](...args),-want,fn);
  continue;
 }
 console.log("compiled controls detected",controls.length);
 return;
});

test("compiled callers preserve source bounds and reject typed Verdict substitution",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"signed-flows-"));
 const caller=(id,expression)=>"\npure flow caller"+id+"(v: Int8) -> Int\n"+
  'contract { intent { "Exercise a typed caller at a signed boundary." } effects {} }\n'+
  "{ return "+expression+" }\n";
 function strict(name,body){
  const path=join(dir,name+".fungi");
  writeFileSync(path,body,{flag:"wx"});
  return spawnSync(process.execPath,["galerina.mjs","check",path,"--strict-types","--strict-governance"],
    {cwd:root,timeout:30000,maxBuffer:131072,encoding:"utf8"});
 }
 const valid=[
  ["widthStore8Exit(128,32,-128,128,1,1,1)",-1],
  ["widthStore8Exit(-129,16,-129,127,1,1,1)",-1],
  ["widthStore16Exit(32768,32,-32768,32768,1,1,1)",-1],
  ["widthStore16Exit(-32769,32,-32769,32767,1,1,1)",-1],
  ["widthNegate8Exit(-128,1,1,1)",-1],
  ["widthNegate16Exit(-32768,1,1,1)",-1],
  ["widthNegate32Exit(-2147483647 - 1,1,1,1)",-1],
  ["widthStore8Exit(v,8,-128,127,1,1,1)",1],
  ["widthStore16Exit(32767,16,-32768,32767,1,1,1)",1]
 ];
 const combined=src+valid.map(([expr],i)=>caller(i,expr)).join("");
 const checked=strict("valid",combined);
 assert.equal(checked.status,0,checked.stdout+checked.stderr);
 assert.doesNotMatch(checked.stdout+checked.stderr,/Unsupported executable bodies withheld/);
 const program=await build(combined);
 for(const [i,[,expected]] of valid.entries()){
  assert.equal(program.exports["caller"+i](-128),expected);
  continue;
 }
 const invalid=[
  ["widthStore8Exit(Verdict.Unknown,8,-128,127,1,1,1)","Int8","Verdict"],
  ["widthStore8Exit(widthProof(1),8,-128,127,1,1,1)","Int8","Verdict"],
  ["widthStore16Exit(v,8,-128,127,1,1,1)","Int16","Int8"],
  ["widthStore8Exit(1,8,-128,127,widthProof(1),1,1)","Int","Verdict"]
 ];
 for(const [i,[expr,wanted,received]] of invalid.entries()){
  const r=strict("invalid-"+i,src+caller(i,expr));
  assert.equal(r.status,1);
  assert.match(r.stdout+r.stderr,/FUNGI-TYPE-005/);
  assert.ok((r.stdout+r.stderr).includes("expects '"+wanted+"' but received '"+received+"'"));
  continue;
 }
 console.log("compiled caller cases",valid.length,"type refusals",invalid.length);
 return;
});
