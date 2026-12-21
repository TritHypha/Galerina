// Independent, read-only pin review. No module is run, repinned, or signed.
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {assembleWAT} from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const root=process.cwd(), baseline="46b547f3f8b32f14e3734c374d5f01c2ee718c2d";
const sha=b=>createHash("sha256").update(b).digest("hex");
function gitBytes(path){
 const r=spawnSync("git",["-C",root,"show",baseline+":"+path],{timeout:10000});
 assert.equal(r.status,0,path);
 return r.stdout;
}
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
for(const [name,asset,src] of [
 ["anchor","packages/fungi/memory/host/env-anchor-beta.wasm",env],
 ["gate",kernel+"secret-gate-admit.wasm",secret],
 ["custody",kernel+"query-custody.wasm",query]
]){
 const original=gitBytes(asset);
 assert.ok(original.equals(readFileSync(resolve(asset))));
 const cwd=mkdtempSync(join(tmpdir(),"pin-review-"));
 const file=join(cwd,name+".fungi");
 writeFileSync(file,src,{flag:"wx"});
 const build=spawnSync(process.execPath,[join(root,"galerina.mjs"),"build",file],{cwd,timeout:120000,encoding:"utf8"});
 assert.equal(build.status,0,build.stderr);
 const fresh=readFileSync(join(cwd,"build",name+".wasm"));
 const wat=readFileSync(join(cwd,"build",name+".wat"),"utf8");
 const clean=wat.split("\n").filter(l=>!/^  \((?:global |func |export ")\$?__fungi_trap_reason/.test(l))
  .join("\n").replace(/\(global.set \$__fungi_trap_reason \(i32.const [0-4]\)\)/g,"");
 const asm=await assembleWAT(clean);
 assert.ok(asm.valid);
 const same=original.equals(Buffer.from(asm.wasm));
 const names=b=>WebAssembly.Module.exports(new WebAssembly.Module(b)).map(x=>x.name);
 const added=names(fresh).filter(n=>!names(original).includes(n));
 console.log(JSON.stringify({name,bytes:[original.length,fresh.length],original:sha(original),fresh:sha(fresh),added,same}));
 assert.deepEqual(added,["__fungi_trap_reason_get","__fungi_trap_reason_clear"]);
 assert.ok(same);
}
