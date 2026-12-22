// Synthetic worker verification. No physical device or production operation.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Worker} from "node:worker_threads";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const source=name=>readFileSync(new URL("../../"+name+".fungi",import.meta.url),"utf8").replaceAll("\r\n","\n");
const body=source("runtime-invariants/hardware_supervisor");
const first=await compile(body,"hardware_supervisor.fungi");
const g=first.exports;
const states=[-2147483648,-128,-1,0,1,2,2147483647];

test("a known fault survives a malformed sibling and a later healthy sample",()=>{
  const verdict=g.evaluateSupervisorTreeK3(0,-1,-128,1,0,3);
  const latch=g.nextSupervisorLatchState(0,verdict);
  const later=g.evaluateSupervisorTreeK3(latch,1,1,1,0,3);
  const tokens=[1,2,3].map(k=>g.admitWorkerTokenK3(latch,later,k));
  assert.deepEqual([verdict,latch,later,...tokens],[-1,1,-1,-1,-1,-1]);
});

test("all supervisor decisions match an independent fault and recovery table",async()=>{
  assert.deepEqual((await compile(body,"hardware_supervisor.fungi")).wasm,first.wasm);
  let cells=0,denied=0,paused=0,healthy=0;
  for(const prior of states)for(const cpu of states)for(const gpu of states)for(const io of states){
    for(const count of [-1,0,1,2,3,99,100,2147483647])for(const limit of [-1,0,1,3,100,101]){
      const sensors=[cpu,gpu,io];
      const bounded=limit>=1&&limit<=100;
      const fault=prior===1||sensors.includes(-1)||(bounded&&count>=limit);
      const ok=prior===0&&bounded&&count>=0&&sensors.every(x=>x===1);
      const expected=fault?-1:ok?1:0;
      const observed=g.evaluateSupervisorTreeK3(prior,cpu,gpu,io,count,limit);
      assert.equal(observed,expected);
      const latch=g.nextSupervisorLatchState(prior,observed);
      assert.equal(latch,Number(prior!==0||fault));
      assert.equal(g.evaluateSupervisorTreeK3(latch,1,1,1,0,3),latch===1?-1:1);
      cells++;
      denied+=Number(observed===-1);
      paused+=Number(observed===0);
      healthy+=Number(observed===1);
      continue;
    }
  }
  assert.equal(cells,115248);
  assert.ok(healthy>0&&denied>0&&paused>0);
  console.log("supervisor-grid",JSON.stringify({cells,healthy,denied,paused,wasm:sha(first.wasm)}));
});

test("a worker cannot bypass a latch, an unknown gate or independent refusal",()=>{
  let cells=0,positive=0;
  for(const latched of states)for(const verdict of states)for(const kind of [...states,3]){
    const token=g.admitWorkerTokenK3(latched,verdict,kind);
    const denied=latched===1||verdict===-1;
    const eligible=latched===0&&verdict===1&&[1,2,3].includes(kind);
    assert.equal(token,denied?-1:eligible?1:0);
    for(const evidence of states)for(const authority of states){
      const exit=g.supervisorWorkerExit(latched,verdict,kind,evidence,authority);
      assert.equal(exit,eligible&&evidence===1&&authority===1?1:-1);
      positive+=Number(exit===1);
      cells++;
      continue;
    }
  }
  assert.deepEqual([cells,positive],[19208,3]);
});

async function simulate(scenario,modules){
  const {gpu,epoch,chunk,scope}=modules;
  const id=31,value=19,kind=2;
  const telemetry=(age,temp)=>gpu.evaluateGpuTelemetryK3(temp,60,68,83,15,50,90,160,25,60,0,age,1000);
  const initial=telemetry(10,50);
  const health=g.evaluateSupervisorTreeK3(0,1,initial,1,0,3);
  const bounds=chunk.validateChunkBoundsK3(4,1,4);
  const overhead=chunk.validateControlPlaneOverheadK3(1,100,1);
  const snapshot=epoch.validateJobSnapshotTokenK3(id,7,1,1,42);
  const admission=chunk.composeChunkAdmissionK3(bounds,overhead,snapshot,initial,initial,
    scope.admitComputeDispatchInScopeK3(0,0,0,health));
  assert.equal(g.supervisorWorkerExit(0,health,kind,admission,1),1);
  const worker=new Worker(new URL("./fixtures/worker-result.mjs",import.meta.url),{
    workerData:{scenario,id,value},env:{},execArgv:[]
  });
  let latch=0,current=0,started=false,failed=false;
  const replies=[];
  const code=await new Promise(resolve=>{
    const timer=setTimeout(()=>{
      failed=true;
      return worker.terminate();
    },10000);
    worker.once("error",()=>{failed=true;return;});
    worker.once("exit",status=>{clearTimeout(timer);return resolve(status);});
    worker.on("message",message=>{
      if(!started&&message==="ready"){
        started=true;
        // Change the evidence while the result is pending, then let the worker reply.
        const gpuState=telemetry(scenario==="stale"?1001:10,scenario==="hot"?68:50);
        const cpu=scenario==="cpu-fault"?-1:1;
        const io=scenario==="cpu-fault"?-128:1;
        current=g.evaluateSupervisorTreeK3(latch,cpu,gpuState,io,0,3);
        latch=g.nextSupervisorLatchState(latch,current);
        if(scenario==="cpu-fault"||scenario==="hot"){
          current=g.evaluateSupervisorTreeK3(latch,1,initial,1,0,3);
          latch=g.nextSupervisorLatchState(latch,current);
        }
        return worker.postMessage("finish");
      }
      if(!started||replies.length>=2){failed=true;return;}
      replies.push(message);
      return;
    });
  });
  const valid=!failed&&started&&code===0&&replies.length===1;
  const row=replies[0];
  const shape=valid&&Array.isArray(row)&&row.length===2&&row.every(Number.isSafeInteger);
  const cpuCheck=shape?Number(row[1]===2*value)*2-1:0;
  const domain=shape?Number(row[0]===id)*2-1:0;
  const fresh=epoch.checkExternalEpochFreshnessK3(7,scenario==="rotated"?8:7);
  const candidate=gpu.admitGpuCandidateK3(cpuCheck,domain,fresh);
  const evidence=chunk.composeChunkAdmissionK3(bounds,overhead,snapshot,current,candidate,
    scope.admitComputeDispatchInScopeK3(scenario==="shutdown"?1:0,0,0,current));
  const exit=g.supervisorWorkerExit(latch,current,kind,evidence,scenario==="revoked"?0:1);
  return [started,failed,code,replies.length,latch,current,evidence,exit];
}

test("recheck a late worker result after cancellation, rotation or authority loss",{timeout:30000},async()=>{
  const modules={};
  for(const [name,path] of Object.entries({
    gpu:"gpu-governance/gpu_governance",epoch:"runtime-invariants/job_snapshot_epoch",
    chunk:"compute-pacing/kernel_chunk_guard",scope:"runtime-invariants/scoped_worker_group"
  })){
    modules[name]=(await compile(source(path),path+".fungi")).exports;
    continue;
  }
  const cases={
    clean:[1,0,1,1,1],
    "cpu-fault":[1,1,-1,-1,-1],
    hot:[1,1,-1,-1,-1],
    stale:[1,0,0,0,-1],
    shutdown:[1,0,1,-1,-1],
    rotated:[1,0,1,-1,-1],
    revoked:[1,0,1,1,-1],
    "wrong-id":[1,0,1,-1,-1],
    "wrong-value":[1,0,1,-1,-1],
    duplicate:[2,0,1,0,-1],
    missing:[0,0,1,0,-1]
  };
  assert.deepEqual(await simulate("abnormal",modules),[true,false,7,1,0,1,0,-1]);
  for(const [scenario,row] of Object.entries(cases)){
    assert.deepEqual(await simulate(scenario,modules),[true,false,0,...row],scenario);
    continue;
  }
});

test("altering each cancellation and enforcement guard changes observed behaviour",async()=>{
  const probes=[
    ["if priorLatchedFault == 1 { return -1 }","evaluateSupervisorTreeK3",[1,1,1,1,0,3],-1,0],
    ["if cpuSensorK3 == -1 { return -1 }","evaluateSupervisorTreeK3",[0,-1,-128,1,0,3],-1,0],
    ["if gpuTelemetryK3 == -1 { return -1 }","evaluateSupervisorTreeK3",[0,-128,-1,1,0,3],-1,0],
    ["if ioHealthK3 == -1 { return -1 }","evaluateSupervisorTreeK3",[0,1,2,-1,0,3],-1,0],
    ["if consecutiveUnknowns >= maxAllowedUnknowns { return -1 }","evaluateSupervisorTreeK3",[0,2,1,1,3,3],-1,0],
    ["if latchedFault == 1 { return -1 }","admitWorkerTokenK3",[1,2,1],-1,0],
    ["if supervisorVerdictK3 == -1 { return -1 }","admitWorkerTokenK3",[0,-1,4],-1,0],
    ["if token != 1 { return -1 }","supervisorWorkerExit",[1,1,1,1,1],-1,1],
    ["if operationEvidenceK3 != 1 { return -1 }","supervisorWorkerExit",[0,1,1,0,1],-1,1],
    ["_ => return -1","supervisorWorkerExit",[0,1,1,1,-128],-1,1]
  ];
  for(const [find,name,args,before,after] of probes){
    assert.equal(body.split(find).length,2,find);
    const change=find.startsWith("_")?"_ => return 1":"";
    const alt=await compile(body.replace(find,change),"hardware_supervisor.fungi");
    assert.equal(g[name](...args),before,find);
    assert.equal(alt.exports[name](...args),after,find);
    continue;
  }
  assert.equal(probes.length,10);
});
