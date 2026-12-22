import test from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {createRequire} from "node:module";
const root=fileURLToPath(new URL("../../",import.meta.url));
const require=createRequire(import.meta.url);
const {mutationStatus,mutationResult}=require("../run-all-tests.cjs");
const {runOwnedProcess}=require("../lib/owned-process-tree.cjs");

test("scope and package failures never report a detection",async()=>{
 assert.equal(await mutationStatus(root,"named",true),"OUT_OF_SCOPE");
 assert.equal(await mutationStatus(root,"core",true),"OUT_OF_SCOPE");
 assert.equal(await mutationStatus(join(root,"scripts"),"all",true),"FIXTURE_ROOT");
 assert.equal(await mutationStatus(root,"all",false),"PACKAGE_FAILURE");
 assert.equal(mutationResult({status:0,stdout:""}),-1);
});
test("a supervised child must report every expected behavioural difference",async()=>{
 const receipt=await runOwnedProcess({
  command:process.execPath,args:[join(root,"scripts/lib/fungi-mutation-review.mjs")],
  cwd:root,env:process.env,timeoutMs:60000,maxOutputBytes:16384,windowsHide:true
 });
 assert.equal(mutationResult(receipt),1,receipt.spawnError?.code??"missing mutation observations");
 assert.equal(await mutationStatus(root,"all",true),"DETECTED_30_OF_30");
 const failures=[
  {timedOut:true},{status:1},{outputLimitExceeded:true},{signal:"SIGTERM"},
  {cleanupAttempted:true,cleanupAcknowledged:false},{stderr:"abnormal exit"},
  {stdout:""},{stdout:receipt.stdout.repeat(2)},
  {stdoutBytes:0},{stderrBytes:1},{cleanupAttempted:true,cleanupAcknowledged:true},
  {stdout:receipt.stdout.replace("type=detected","type=unresolved")},
  {stdout:receipt.stdout.replace("copy=detected","copy=survived")},
  {stdout:receipt.stdout.replace("wire=detected","wire=equivalent")},
  {stdout:receipt.stdout.replace("minimum=detected","range=detected")},
  {stdout:receipt.stdout.replace("page-room=detected","page-room=survived")},
  {stdout:receipt.stdout.replace("class-fallback=detected","class-fallback=unresolved")},
  {stdout:receipt.stdout.replace("bool-control=equivalent","bool-control=detected")}
 ];
 for(const patch of failures)assert.equal(mutationResult({...receipt,...patch}),-1);
});
