// Application adapter for node:test. All application input is declarative.
// The only executable child is this installed verifier under the process warden.
import {readFileSync,writeFileSync,mkdtempSync,lstatSync,realpathSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join,resolve,basename} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import supervisor from "./owned-process-tree.cjs";
import {checkClaims,observeClaims} from "./fungi-mutation-engine.mjs";

const script=fileURLToPath(import.meta.url);
const sha=x=>createHash("sha256").update(x).digest("hex");
const withheld=Object.freeze({exit:-1,claims:Object.freeze([])});
const jobHash=(src,plan)=>sha(JSON.stringify([sha(src),sha(plan)]));
const sourceName="subject.fungi",planName="claims.json";
function ordinary(file,limit){
 const st=lstatSync(file,{throwIfNoEntry:false});
 return st?.isFile()===true&&st.nlink===1&&st.size>0&&st.size<=limit&&realpathSync.native(file)===file;
}
function sameFile(file,original){
 if(!ordinary(file,131072))return false;
 return readFileSync(file).equals(original);
}

export function verifyAppReceipt(r,digest,claims){
 if(!checkClaims(claims)||!r||r.status!==0||r.timedOut!==false||r.outputLimitExceeded!==false)return withheld;
 if(r.cleanupAttempted!==false||r.cleanupAcknowledged!==false||r.stderr!==""||r.stderrBytes!==0)return withheld;
 if(r.processClear!==true||typeof digest!=="string")return withheld;
 if(!/^[a-f0-9]{64}$/.test(digest)||typeof r.stdout!=="string"||r.stdoutBytes!==Buffer.byteLength(r.stdout))return withheld;
 if(!r.stdout.startsWith(digest+" ")||!r.stdout.endsWith("\n"))return withheld;
 const entries=r.stdout.slice(65,-1).split(" ");
 if(entries.length!==claims.length)return withheld;
 const states=["detected","survived","unresolved","source-drift"];
 for(const [i,entry] of entries.entries()){
  if(!states.some(s=>entry===claims[i][0]+"="+s))return withheld;
  continue;
 }
 const exit=entries.every(x=>x.endsWith("=detected"))?1:-1;
 return Object.freeze({exit,claims:Object.freeze(entries)});
}

async function run(source,claims){
 if(!(source instanceof URL)||source.protocol!=="file:"||source.host||source.search||source.hash)return withheld;
 const file=fileURLToPath(source);
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]*\.fungi$/.test(basename(file))||!ordinary(file,131072))return withheld;
 if(!checkClaims(claims))return withheld;
 const plan=JSON.stringify(claims);
 if(Buffer.byteLength(plan)>131072)return withheld;
 const rows=JSON.parse(plan);
 if(!checkClaims(rows))return withheld;
 const original=readFileSync(file);
 const digest=jobHash(original,plan);
 const root=mkdtempSync(join(tmpdir(),"fungi-app-test-"));
 writeFileSync(join(root,sourceName),original,{flag:"wx",mode:0o600});
 writeFileSync(join(root,planName),plan,{flag:"wx",mode:0o600});
 const env={};
 for(const key of ["SystemRoot","WINDIR","PATH","TEMP","TMP","TMPDIR"]){
  if(typeof process.env[key]==="string")env[key]=process.env[key];
  continue;
 }
 const [run]=await Promise.allSettled([supervisor.runOwnedProcess({
  command:process.execPath,args:[script,digest],cwd:root,env,timeoutMs:60000,
  maxOutputBytes:16384,windowsHide:true
 })]);
 if(!sameFile(file,original)||!sameFile(join(root,sourceName),original))return withheld;
 if(!ordinary(join(root,planName),131072)||readFileSync(join(root,planName),"utf8")!==plan)return withheld;
 if(run.status!=="fulfilled")return withheld;
 const report=run.value;
 const clear=value=>typeof value==="object"&&!value;
 const processClear=clear(report.spawnError)&&clear(report.signal);
 return verifyAppReceipt({...report,processClear},digest,rows);
}

export async function reviewFungiApp(source,claims){
 const [result]=await Promise.allSettled([run(source,claims)]);
 if(result.status!=="fulfilled")return withheld;
 return result.value;
}

async function worker(){
 const digest=process.argv[2];
 if(process.argv.length!==3||!/^[a-f0-9]{64}$/.test(digest))return 1;
 const dir=process.cwd();
 if(!/^fungi-app-test-[a-zA-Z0-9_-]{6}$/.test(basename(dir)))return 1;
 const file=join(dir,sourceName),catalogue=join(dir,planName);
 if(!ordinary(file,131072)||!ordinary(catalogue,131072))return 1;
 const source=readFileSync(file),plan=readFileSync(catalogue);
 if(jobHash(source,plan)!==digest)return 1;
 const rows=JSON.parse(plan.toString("utf8"));
 if(!checkClaims(rows))return 1;
 const reports=await observeClaims(dir,file,rows);
 if(reports.length!==rows.length||!sameFile(file,source))return 1;
 process.stdout.write(digest+" "+reports.join(" ")+"\n");
 return 0;
}
if(typeof process.argv[1]==="string"&&resolve(process.argv[1])===script){
 const [done]=await Promise.allSettled([worker()]);
 process.exitCode=done.status==="fulfilled"?done.value:1;
}
