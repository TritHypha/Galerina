// Diagnostic catalogue, synthetic inputs, no authority. Only temporary copies are compiled.
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {basename,join} from "node:path";
import {compile,sha} from "../../packages/fungi/core/tensor-plugin/wasm/build.mjs";

const core="packages/fungi/core/";
const widths=core+"k3-widths/src/typed-boundary-review.fungi";
const life=core+"memory-lifecycle/src/memory_lifecycle.fungi";
const envelope=core+"memory-envelope/src/memory_envelope.fungi";
const example="docs/examples/golden/001-bool-if.fungi";
// Claim, original, one unique edit, function, witness, oracle, expected faulty result.
// A changed hash never earns a detection. A trap or missing witness is unresolved.
const claims=[
 ["compiler-max","packages-ts/galerina-core-compiler/src/self-hosted/i32-max.fungi",
  "return 2147483647","return 2147483646","i32Max",[],2147483647,2147483646],
 ["runtime-fresh","packages-ts/galerina-core-runtime/src/self-hosted/passive-plan-replay-admission.fungi",
  "if fresh == false { return 0 - 1 }","if fresh == false { return 1 }","freshnessVerdict",[0],-1,1],
 ["example-branch",example,"return 333","return 777","boolToInt",[0],333,777],
 ["copy",life,"if copyTracked == 0 { return -1 }","if copyTracked == 0 { return 1 }","k3LifeM05Custody",[0,1,1,1],-1,1],
 ["consumed",life,"if consumedHandles > handleLimit","if consumedHandles >= handleLimit","k3LifeM18Consumed",[1,1,1],1,-1],
 ["quarantine",life,"if quarantineBytes > quarantineLimit","if quarantineBytes >= quarantineLimit","k3LifeM19Quarantine",[1,1,1],1,-1],
 ["cancel",envelope,"if cancelRequested == 1 { return -1 }","if cancelRequested == 1 { return 1 }","k3MemCancel",[1,0],-1,1],
 ["worker",envelope,"if workerActiveOnCancel == 1 { return -1 }","if workerActiveOnCancel == 1 { return 1 }","k3MemCancel",[0,1],-1,1],
 ["range",widths,"if value > high","if value >= high","reviewStore",[10,8,127,8,-128,127,1],1,-1],
 ["type",widths,"20 => return -1","20 => return 1","reviewStore",[20,8,1,8,0,1,1],-1,1],
 ["minimum",widths,"ready, reviewInterval(value, -127","ready, reviewInterval(value, -128","reviewNegate",[10,8,-128,1],-1,1],
 ["dominance",widths,"if b == -1 { return -1 }","if b == -1 { return 0 }","reviewMeet",[0,-1],-1,0],
 ["wire",widths,"if v < -1 { return -1 }","if v < -1 { return 1 }","reviewOne",[1,-128,-1,-1,-1,-1,-1],-1,0],
 ["conjunction",widths,"return reviewMeet(reviewMeet(origin, limits), reviewMeet(fresh, within))",
  "return reviewNot(reviewMeet(reviewNot(reviewMeet(origin, limits)), reviewNot(reviewMeet(fresh, within))))",
  "reviewStore",[10,8,1,8,0,1,0],0,1],
 ["authority",widths,"if independent != 1 { return -1 }","if independent != 1 { return 1 }","reviewExit",[1,1,0],-1,1]
];

async function execute(folder,file,source,flow,args){
 const path=join(folder,basename(file));
 writeFileSync(path,source,{flag:"wx",encoding:"utf8"});
 const result=await compile(readFileSync(path,"utf8"),basename(file));
 if(result.exports[flow]?.length!==args.length)return {status:"unresolved"};
 const actual=result.exports[flow](...args);
 if(!Number.isSafeInteger(actual))return {status:"unresolved"};
 return {status:"observed",actual};
}

async function compare(root,row,source){
 const [id,file,find,edit,flow,args,expected,fault]=row;
 if(find===edit||expected===fault||source.split(find).length!==2)return "unresolved";
 const original=await execute(mkdtempSync(join(root,id+"-baseline-")),file,source,flow,args);
 if(original.status!=="observed"||original.actual!==expected)return "unresolved";
 const mutated=await execute(mkdtempSync(join(root,id+"-variant-")),file,source.replace(find,edit),flow,args);
 if(mutated.status!=="observed")return "unresolved";
 if(mutated.actual===expected)return "survived";
 if(mutated.actual!==fault)return "unresolved";
 return "detected";
}

async function verify(root,row){
 const file=new URL("../../"+row[1],import.meta.url);
 const original=readFileSync(file);
 const [run]=await Promise.allSettled([compare(root,row,original.toString("utf8").replaceAll("\r\n","\n"))]);
 if(sha(original)!==sha(readFileSync(file)))return "source-drift";
 if(run.status!=="fulfilled")return "unresolved";
 return run.value;
}

// A survivor is not a proof of equivalence. Exhaust this complete Bool domain.
async function booleanControl(root){
 const file=new URL("../../"+example,import.meta.url);
 const original=readFileSync(file);
 const source=original.toString("utf8").replaceAll("\r\n","\n");
 if(source.split("if value {").length!==2)return "unresolved";
 const variant=source.replace("if value {","if value == true {");
 for(const [arg,expected] of [[0,333],[1,777]]){
  const baseline=await execute(mkdtempSync(join(root,"bool-original-")),example,source,"boolToInt",[arg]);
  const candidate=await execute(mkdtempSync(join(root,"bool-variant-")),example,variant,"boolToInt",[arg]);
  if(baseline.actual!==expected||candidate.actual!==expected)return "unresolved";
 }
 if(sha(original)!==sha(readFileSync(file)))return "source-drift";
 return "equivalent";
}

async function review(){
 const root=mkdtempSync(join(tmpdir(),"galerina-mutation-review-"));
 const results=[];
 for(const row of claims){
  const status=await verify(root,row);
  results.push(row[0]+"="+status);
 }
 const [control]=await Promise.allSettled([booleanControl(root)]);
 const proof=control.status==="fulfilled"?control.value:"unresolved";
 console.log(results.join(" ")+" bool-control="+proof);
 if(proof!=="equivalent")return 1;
 if(results.length!==15||results.some(r=>!r.endsWith("=detected")))return 1;
 return 0;
}
process.exitCode=await review();
