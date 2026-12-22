// Verification only. The parent bounds the whole child process. Never execute app JS.
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {types} from "node:util";
import {join} from "node:path";
import {compile,sha} from "../../packages/fungi/core/tensor-plugin/wasm/build.mjs";
import {parseProgram} from "../../packages-ts/galerina-core-compiler/dist/index.js";

const policy=new URL("../../packages/fungi/core/mutation-testing/src/observations.fungi",import.meta.url);
const i32=n=>Number.isSafeInteger(n)&&!Object.is(n,-0)&&n>=-2147483648&&n<=2147483647;
function dense(a,max){
 if(types.isProxy(a)||!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype)return false;
 if(a.length>max||Reflect.ownKeys(a).length!==a.length+1)return false;
 for(let i=0;i<a.length;i++){
  const slot=Object.getOwnPropertyDescriptor(a,i);
  if(!slot||!Object.hasOwn(slot,"value"))return false;
  continue;
 }
 return true;
}
const atom=s=>typeof s==="string"&&s.length<=1024&&s.isWellFormed();
const claimId=id=>atom(id)&&/^[a-z][a-z0-9-]{0,39}$/.test(id);

export function checkClaims(claims){
 if(!dense(claims,32)||claims.length===0)return false;
 const ids=new Set();
 for(const row of claims){
  if(!dense(row,7)||row.length!==7)return false;
  const [id,find,edit,flow,args,expected,fault]=row;
  if(!claimId(id)||ids.has(id))return false;
  if(!atom(find)||!find.length||!atom(edit)||find===edit)return false;
  if(!atom(flow)||!/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(flow))return false;
  if(!dense(args,32)||!args.every(i32)||!i32(expected)||!i32(fault)||expected===fault)return false;
  ids.add(id);
  continue;
 }
 return true;
}

// Limit witnesses to pure standalone scalar flows. Reject implicit WASM
// narrowing and reject edits to the function signature before invoking it.
export async function observe(root,source,flow,args){
 const path=join(mkdtempSync(join(root,"build-")),"case.fungi");
 writeFileSync(path,source,{flag:"wx",mode:0o600});
 const text=readFileSync(path,"utf8");
 if(text!==source)return {observed:false};
 const parsed=parseProgram(text,"case.fungi",{requireVersionHeader:true});
 const selected=parsed.flows.filter(f=>f.name===flow);
 if(selected.length!==1||selected[0].qualifier!=="pure"||selected[0].returnType!=="Int")return {observed:false};
 const params=selected[0].params.map(p=>p.split(":").at(-1).trim());
 if(params.length!==args.length||!args.every(i32))return {observed:false};
 for(const [i,type] of params.entries()){
  if(type==="Int")continue;
  if(type==="Bool"&&(args[i]===0||args[i]===1))continue;
  return {observed:false};
 }
 const built=await compile(text,"case.fungi");
 const fn=built.exports[flow];
 if(typeof fn!=="function"||fn.length!==args.length)return {observed:false};
 const actual=fn(...args);
 const reason=built.exports.__fungi_trap_reason_get;
 if(typeof reason==="function"&&reason()!==0)return {observed:false};
 if(!i32(actual))return {observed:false};
 return {observed:true,signature:params.join(","),actual};
}

async function compare(root,source,row,g){
 const [,find,edit,flow,args,expected,fault]=row;
 const at=source.indexOf(find);
 if(at<0||at!==source.lastIndexOf(find))return "unresolved";
 const mutated=source.slice(0,at)+edit+source.slice(at+find.length);
 const a=await observe(root,source,flow,args);
 if(!a.observed||a.actual!==expected)return "unresolved";
 const b=await observe(root,mutated,flow,args);
 if(!b.observed||a.signature!==b.signature)return "unresolved";
 const result=g.mutationEvidence(a.actual,b.actual,expected,fault);
 if(result===1&&g.mutationExit(result)===1)return "detected";
 if(result===-1)return "survived";
 return "unresolved";
}

async function loadMutationPolicy(){
 const source=readFileSync(policy,"utf8").replaceAll("\r\n","\n");
 const {exports:g}=await compile(source,"observations.fungi");
 const controls=[[1,-1,1,-1,1],[1,1,1,-1,-1],[0,-1,1,-1,0],[1,0,1,-1,0],[1,1,1,1,0]];
 for(const [before,after,expected,predicted,evidence] of controls){
  if(g.mutationEvidence(before,after,expected,predicted)!==evidence)return {ready:false};
  if(g.mutationExit(evidence)!==(evidence===1?1:-1))return {ready:false};
  continue;
 }
 if(g.mutationExit(-128)!==-1)return {ready:false};
 return {ready:true,g};
}

export async function observeClaims(root,file,claims){
 if(!checkClaims(claims))return [];
 const checked=await loadMutationPolicy();
 if(!checked.ready)return claims.map(([id])=>id+"=unresolved");
 const {g}=checked;
 const original=readFileSync(file);
 const source=new TextDecoder("utf-8",{fatal:true}).decode(original).replaceAll("\r\n","\n");
 const results=[];
 for(const row of claims){
  const [run]=await Promise.allSettled([compare(root,source,row,g)]);
  if(sha(original)!==sha(readFileSync(file)))return claims.map(([id])=>id+"=source-drift");
  const status=run.status==="fulfilled"?run.value:"unresolved";
  results.push(row[0]+"="+status);
  continue;
 }
 return results;
}
