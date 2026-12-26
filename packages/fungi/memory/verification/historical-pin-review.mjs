// Read-only review of three historical modules. Retains shipped bytes and pins.
// A successful review explains the rebuild difference; it never authorises repinning.
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {loadBehaviouralClosureModules} from "../host/behavioural-closure.mjs";

const root=resolve(fileURLToPath(new URL(".",import.meta.url)),"..","..","..","..");
const baseline="46b547f3f8b32f14e3734c374d5f01c2ee718c2d";
const sha=b=>createHash("sha256").update(b).digest("hex");
const pins={
 anchor:{shipped:"f87b2ad4924db3bddee0c7b6f2ccd7ccbafd68e4d81e0cf226638f7197d5b1c4",rebuilt:"4514d959004f8ba84d0eb570bd949cb330182b144d9ecaf26ed96b1bc776cc6a"},
 gate:{shipped:"5b11c9d4e8ae92cdfdd930a112211c1996b791a2beaf24560699fb4416da37cd",rebuilt:"7c936ff03b9f0081902e940842744ac0b0679d7039827727b28e26458baed5c9"},
 custody:{shipped:"d9982e86efb1e7d6226d9e00cfe321061d362665f5ff68e4029584c629f348cf",rebuilt:"e0dfb1ac2750ec424865665b9d2cbddda3d94361c94b42e6a6d62d29f102e317"},
};
function gitBytes(path){
 const r=spawnSync("git",["-C",root,"show",baseline+":"+path],{timeout:10000});
 assert.equal(r.status,0,path);
 return r.stdout;
}
export async function reviewHistoricalPins(){
 const {assembleWAT}=await import("../../../../packages-ts/galerina-core-compiler/dist/index.js");
 const modules=loadBehaviouralClosureModules();
 assert.equal(modules.k3,1);
const unit=name=>gitBytes("packages/fungi/memory/src/"+name+".fungi").toString("utf8");
const strip=s=>s.slice(s.indexOf("@version 1")+10);
const env=["c-boundary","release-commit-point","secrets-provider-port","env-anchor-beta"]
 .map((name,i)=>{
  const body=unit(name).split("\n").filter(l=>!/^import\s+"/.test(l)).join("\n");
  if(i===0)return body;
  return body.replace(/^@version 1\s*$/m,"");
 }).join("\n")+"\n";
const flat=unit("secret-gate").replace('\nimport "./c-boundary.fungi"\n',"").replace('\nimport "./release-commit-point.fungi"\n',"");
const secret=[unit("c-boundary"),strip(unit("release-commit-point")),strip(flat)].join("\n");
const query=unit("c-boundary")+"\n"+strip(unit("query-custody").replace('\nimport "./c-boundary.fungi"\n',"\n"));
const kernel="packages-ts/galerina-framework-app-kernel/assets/";
 const results=[];
 for(const [name,asset,src] of [
 ["anchor","packages/fungi/memory/host/env-anchor-beta.wasm",env],
 ["gate",kernel+"secret-gate-admit.wasm",secret],
 ["custody",kernel+"query-custody.wasm",query]
]){
 const original=gitBytes(asset);
 const current=readFileSync(resolve(root,asset));
 const builds=[];
 for(let i=0;i<2;i++){
  const cwd=mkdtempSync(join(tmpdir(),"pin-review-"));
  try{
   const file=join(cwd,name+".fungi");
   writeFileSync(file,src,{flag:"wx"});
   const build=spawnSync(process.execPath,[join(root,"galerina.mjs"),"build",file],{cwd,timeout:120000,encoding:"utf8"});
   assert.equal(build.status,0,build.stderr);
   builds.push({wasm:readFileSync(join(cwd,"build",name+".wasm")),wat:readFileSync(join(cwd,"build",name+".wat"),"utf8")});
  }finally{
   rmSync(cwd,{recursive:true,force:true});
  }
 }
 const fresh=builds[0].wasm;
 const clean=builds[0].wat.split("\n").filter(l=>!/^  \((?:global |func |export ")\$?__fungi_trap_reason/.test(l))
  .join("\n").replace(/\(global.set \$__fungi_trap_reason \(i32.const [0-4]\)\)/g,"");
 const asm=await assembleWAT(clean);
 assert.ok(asm.valid);
 const names=b=>WebAssembly.Module.exports(new WebAssembly.Module(b)).map(x=>x.name);
 const added=names(fresh).filter(n=>!names(original).includes(n));
 const removed=names(original).filter(n=>!names(fresh).includes(n));
 const verdict=v=>v?1:-1;
 const k3=modules.closure.closureHistoricalPinK3(
  verdict(sha(original)===pins[name].shipped&&current.equals(original)),
  verdict(original.equals(Buffer.from(asm.wasm))),
  verdict(fresh.equals(builds[1].wasm)&&sha(fresh)===pins[name].rebuilt),
  removed.length===0&&JSON.stringify(added)===JSON.stringify(["__fungi_trap_reason_get","__fungi_trap_reason_clear"])?added.length:0);
 results.push(Object.freeze({name,k3,shipped:sha(current),rebuilt:sha(fresh),added,repinned:false}));
 }
 return Object.freeze(results);
}
