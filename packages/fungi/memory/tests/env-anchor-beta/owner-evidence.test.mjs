import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,chmodSync,linkSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {loadEnvAnchorBeta,EnvAnchorRefused} from "../../host/env-anchor-beta-host.mjs";

test("unverified owner never reaches parsing, known excessive access dominates uncertainty",async t=>{
 const dir=mkdtempSync(join(tmpdir(),"access-evidence-"));
 const file=join(dir,"invalid.txt"),link=join(dir,"other.txt");
 writeFileSync(file,"not an assignment",{flag:"wx",mode:0o600});
 const options={manifest:[{name:"EVIDENCE_ONLY",hexBytes:1}],argv:[],faultProbe:()=>false};
 const check=async (path,modeClass,code)=>{
  await assert.rejects(loadEnvAnchorBeta({...options,envPath:path,modeClass}),e=>{
   assert.ok(e instanceof EnvAnchorRefused);
   assert.deepEqual([e.code,e.evidence,e.exit,e.key],[code,code===181?0:-1,-1,""]);
   return true;
  });
  return code;
 };
 const linux=process.platform==="linux";
 assert.equal(await check(file,0,linux?111:181),linux?111:181);
 await check(file,2,181);
 await check(file,1,180);
 await check(file,4294967296,111);
 await check(join(dir,"missing"),0,181);
 chmodSync(file,0o640);
 await check(file,0,linux?180:181);
 chmodSync(file,0o600);
 linkSync(file,link);
 await check(link,0,181);
 t.diagnostic("No verified owner or multiple links => evidence 0, exit -1");
 return;
});
