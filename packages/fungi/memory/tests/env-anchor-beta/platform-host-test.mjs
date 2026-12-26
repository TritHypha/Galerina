// Windows must refuse files whose ownership cannot be verified.
// The unchanged POSIX assertions are executed in Ubuntu WSL2.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,win32} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const runs=new Map();

function wslPath(path){
 const resolved=win32.resolve(path);
 const match=/^([A-Za-z]):\\(.*)$/.exec(resolved);
 assert.ok(match,"WSL verification requires a local drive path");
 return "/mnt/"+match[1].toLowerCase()+"/"+match[2].replaceAll("\\","/");
}

function linuxResults(fileUrl){
 if(!runs.has(fileUrl)){
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  const file=wslPath(fileURLToPath(fileUrl));
  const r=spawnSync("wsl.exe",["-d","Ubuntu","--exec","/usr/bin/env","PATH=/usr/local/bin:/usr/bin:/bin",
   "/usr/bin/node","--test","--test-concurrency=1","--test-reporter=tap",file],
   {encoding:"utf8",timeout:120000,env,maxBuffer:8*1024*1024});
  runs.set(fileUrl,r);
 }
 return runs.get(fileUrl);
}

export function platformHostTest(test,fileUrl){
 return (name,fn)=>{
  if(process.platform!=="win32")return test(name,fn);
  return test(name,async t=>{
   const hostUrl=new URL("../../host/env-anchor-beta-host.mjs",fileUrl);
   const {loadEnvAnchorBeta,EnvAnchorRefused}=await import(hostUrl.href);
   const dir=mkdtempSync(join(tmpdir(),"windows-owner-refusal-"));
   try{
    const file=join(dir,"synthetic.txt");
    const value="cd".repeat(16);
    writeFileSync(file,"TEST_CANARY="+value+"\n",{flag:"wx",mode:0o600});
    let probes=0;
    await assert.rejects(loadEnvAnchorBeta({
     envPath:file,manifest:[{name:"TEST_CANARY",hexBytes:16}],argv:[],modeClass:0,
     faultProbe:()=>{probes++;return false;},
    }),error=>{
     assert.ok(error instanceof EnvAnchorRefused);
     assert.deepEqual([error.code,error.evidence,error.exit,error.key],[181,0,-1,""]);
     assert.equal(String(error).includes(value),false);
     return true;
    });
    assert.equal(probes,0);
   }finally{
    rmSync(dir,{recursive:true,force:true});
   }
   const r=linuxResults(fileUrl);
   assert.equal(r.error,undefined,"Ubuntu WSL2 is required for the POSIX assertions");
   const lines=String(r.stdout||"").split(/\r?\n/);
   assert.ok(lines.some(l=>/^ok [0-9]+ - /.test(l)&&l.replace(/^ok [0-9]+ - /,"")===name),
    "POSIX test did not pass: "+name+"\n"+String(r.stdout||"")+"\n"+String(r.stderr||""));
   assert.equal(r.status,0,"Ubuntu WSL2 test file failed\n"+String(r.stdout||"")+"\n"+String(r.stderr||""));
   t.diagnostic("Windows refused with 181; original POSIX assertions passed in Ubuntu WSL2.");
  });
 };
}
