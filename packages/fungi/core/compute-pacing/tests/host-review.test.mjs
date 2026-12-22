// Pure in-process simulation. No dispatch to hardware, wallets or network.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

async function build(name){
 const source=readFileSync(new URL("../../"+name+".fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
 const result=await compile(source,name+".fungi");
 console.log("host proof",name,sha(result.wasm));
 return result.exports;
}
function conjunction(row){
 if(row.includes(-1))return -1;
 if(row.every(v=>v===1))return 1;
 return 0;
}
test("full candidate, epoch and pacing cross-product with an independent effect decision",async()=>{
 const device=await build("gpu-governance/gpu_governance");
 const runtime=await build("runtime-invariants/job_snapshot_epoch");
 const pacing=await build("compute-pacing/kernel_chunk_guard");
 const gate=await build("k3-widths/src/typed-boundary-review");
 const values=[-128,-1,0,1,2];
 let tested=0,positive=0;
 for(const [seen,active,fresh] of [[2,2,1],[1,2,-1],[2,1,0],[0,1,0],[1,0,0]]){
  const epoch=runtime.checkExternalEpochFreshnessK3(seen,active);
  assert.equal(epoch,fresh);
  for(const cpu of values)for(const domain of values)for(const current of values){
   const observed=device.admitGpuCandidateK3(cpu,domain,current);
   const expected=conjunction([cpu,domain,current]);
   assert.equal(observed,expected);
   for(const thermal of values)for(const authorised of values){
    const combined=pacing.composeChunkAdmissionK3(1,1,1,thermal,observed,epoch);
    const reference=conjunction([thermal,expected,fresh]);
    assert.equal(combined,reference);
    const exit=gate.reviewExit(combined,1,authorised);
    assert.equal(exit,reference===1&&authorised===1?1:-1);
    tested++;
    positive+=Number(exit===1);
   }
  }
 }
 assert.deepEqual([tested,positive],[15625,1]);
});
