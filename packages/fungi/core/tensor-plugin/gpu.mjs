// Package-private, one isolated process per request. No global GPU settings are changed.
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {join} from "node:path";
import {performance} from "node:perf_hooks";
import {setTimeout as delay} from "node:timers/promises";
import {checkedWorker, gate, gateId, workerId, loadModule, observerId} from "./artifacts.mjs";
import {verifyResult} from "./cpu.mjs";
import {referencePassive} from './passive-reference.mjs';
import {runPassiveSlice} from '../compute-pacing/passive-supervisor.mjs';
import {readBackend, snapshotJob} from "./input.mjs";

const fields = [
  "name","pci.bus_id","power.limit","power.default_limit","power.draw","temperature.gpu",
  "utilization.gpu","memory.free","clocks_event_reasons.hw_thermal_slowdown",
  "clocks_event_reasons.sw_thermal_slowdown","clocks_event_reasons.hw_power_brake_slowdown",
  "clocks_event_reasons.hw_slowdown","clocks_event_reasons.sw_power_cap"
];
export function childOptions() {
  const {SystemRoot, TEMP, TMP, LOCALAPPDATA} = process.env;
  if (!/^[a-z]:\\[\w .-]+$/i.test(SystemRoot)) throw Error("unknown system directory");
  const cwd = join(SystemRoot,"System32");
  return {cwd,env:{SystemRoot,windir:SystemRoot,Path:cwd,TEMP,TMP,LOCALAPPDATA,
    ProgramData:process.env.ProgramData, ProgramFiles:process.env.ProgramFiles}};
}
// Old evidence decoder only. No live authorization uses text or caller-supplied data.
export function decodeSample(row, temps, ageMs) {
  const parts = row.trim().split(",").map(x => x.trim());
  const [name,pci,limit,board,watts,temp,util,free,...flags] = parts;
  const bus = /^[\da-f]{8}:([\da-f]{2}):[\da-f]{2}\.[0-7]$/i.exec(pci);
  const slowdown = [...temps.matchAll(/^\s*GPU Slowdown Temp\s*:\s*(\d{1,3}) C\s*$/gm)];
  if (parts.length !== fields.length || name !== "NVIDIA GeForce RTX 2060" || !bus ||
      slowdown.length !== 1 || ![temp,util,free].every(v => /^\d{1,5}$/.test(v)) ||
      ![limit,board,watts].every(v => /^\d{1,4}(\.\d{1,3})?$/.test(v)) ||
      !Number.isSafeInteger(ageMs) || ageMs < 0 || ageMs > 2000) throw Error("unknown device telemetry");
  const mw = v => Math.round(Number(v) * 1000);
  const allowed = gate.admitTensorDeviceK3(+temp, +slowdown[0][1], mw(watts), mw(board), mw(limit),
    +util, flags.every(f => f === "Not Active") ? 0 : 1, ageMs, +free);
  if (allowed !== 1) throw Error("GPU telemetry withheld (" + allowed + ")");
  return {bus:parseInt(bus[1],16), tempC:+temp, powerW:+watts, utilPct:+util, freeMiB:+free,
    limitW:+limit, slowdownC:+slowdown[0][1], ageMs};
}

const governor = loadModule("gpu_governance");
let sensor;
export function decodeNvml(buf,ageMs) {
  if (!Buffer.isBuffer(buf) || buf.length!==44 || !Number.isInteger(ageMs) || ageMs<0 || ageMs>2000)
    throw Error("missing or stale NVML evidence");
  const values=Array.from({length:11},(_,i)=>buf.readUInt32LE(4*i));
  const [bus,temp,slow,draw,board,limit,util,free,lo,hi,device]=values;
  // NVML bit zero identifies idle. Withhold for every other bit, including unknown reasons.
  if (bus>255 || device>31 || lo>1 || hi!==0 || values.some(v=>v>2147483647))
    throw Error("GPU identity or clock event refusal");
  const watts=Math.ceil(draw/1000), ceiling=Math.floor(limit/1000);
  const allowed=gate.admitTensorDeviceK3(temp,slow,draw,board,limit,util,0,ageMs,free);
  if (allowed!==1 || governor.evaluateGpuTelemetryK3(temp,60,70,slow,15,watts,ceiling,190,util,65,0,ageMs,2000)!==1 ||
      governor.admitGpuVramBudget(2,0,2,free,1024)!==1) throw Error("GPU telemetry withheld");
  const sliceMs=governor.planGpuDispatchSlice(1,temp,60,70,watts,ceiling,20,20);
  const gapMs=governor.recommendGpuDutyGapMs(1,temp,60,70,util,65,6,100);
  if (sliceMs<1 || sliceMs>20 || gapMs<6 || gapMs>100) throw Error("GPU pacing withheld");
  return {bus,device,tempC:temp,powerW:draw/1000,utilPct:util,freeMiB:free,limitW:limit/1000,
    slowdownC:slow,ageMs,sliceMs,gapMs,idle:lo===1};
}
export function observe() {
  if (process.platform!=="win32" || process.arch!=="x64") throw Error("requires Windows x64");
  childOptions();
  sensor ??= createRequire(import.meta.url)(checkedWorker("observer.node"));
  const start=performance.now();
  const buf=sensor();
  return decodeNvml(buf, Math.ceil(performance.now()-start));
}

export function parseReply(bytes, count, dtype) {
  const lf = bytes.indexOf(10);
  if (lf < 0 || lf > 40 || bytes.length !== lf + 1 + 4 * count) throw Error("wrong GPU frame length");
  const done = /^DONE ([1-9]\d{0,7}) ([1-9]\d{0,7})$/.exec(bytes.toString("latin1",0,lf));
  if (!done) throw Error("invalid GPU result");
  const output = dtype === "i8" ? new Int32Array(count) : new Float32Array(count);
  new Uint8Array(output.buffer).set(bytes.subarray(lf + 1));
  return {output, dispatchUs:Number(done[1]), transferUs:Number(done[2])};
}

let busy = false;
export function acquire() {
  if (busy) throw Error("GPU worker busy");
  busy = true;
  let held=true;
  return ()=>{if(held){held=false;busy=false;}};
}
async function gpuCandidate(job, first) {
  const release=acquire();
  let gap=first.gapMs;
  try {
    const {opId,typeId,m,n,k,scale,a,b,count} = job;
    const args = [opId,typeId,m,n,k].map(String);
    args.push(typeId === 1 && Object.is(scale,-0) ? "-0" : String(scale));
    const samples = [first];
    const frame = await runPassiveSlice('gpu', signal => new Promise((resolve,reject) => {
      if (signal.aborted) return reject(Error('GPU slice cancelled'));
      const deadline = performance.now() + 10000;
      const worker = spawn(checkedWorker(),args,{...childOptions(),stdio:["pipe","pipe","pipe"]});
      let ready = false, error, data = Buffer.alloc(0);
      function fail(reason) {
        if (error) return;
        error = reason;
        worker.kill();
      }
      const timer = setTimeout(() => fail(Error("worker deadline")), 10000);
      const cancel = () => fail(Error('GPU slice deadline'));
      signal.addEventListener('abort', cancel, {once:true});
      worker.on("error",fail);
      worker.stdin.on("error",fail);
      worker.stdout.on("error",fail);
      worker.stderr.on("error",fail);
      worker.stderr.on("data",() => fail(Error("worker diagnostic received")));
      worker.stdout.on("data",part => {
        if (error) return;
        try {
          if (data.length + part.length > (ready ? 40+4*count : 16)) throw Error("worker overrun");
          data = Buffer.concat([data,part]);
          if (ready || !data.includes(10)) return;
          const header = /^READY (\d{1,3})\n$/.exec(data.toString("latin1"));
          if (!header || Number(header[1]) !== first.bus) throw Error("GPU bus mismatch");
          const sample = observe();
          if (performance.now() >= deadline) throw Error("worker deadline");
          if (sample.bus !== first.bus) throw Error("stale GPU device");
          samples.push(sample);
          gap=Math.max(gap,sample.gapMs);
          ready = true;
          data = Buffer.alloc(0);
          worker.stdin.end('G');
        } catch (e) { fail(e); }
      });
      worker.once("close", code => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        if (error) return reject(error);
        if (performance.now() >= deadline) return reject(Error("worker deadline"));
        if (code !== 0 || !ready) return reject(Error("GPU worker refused"));
        resolve(data);
      });
      worker.stdin.write(new Uint8Array(a.buffer));
      if (b.length) worker.stdin.write(new Uint8Array(b.buffer));
    }));
    const last = observe();
    if (last.bus !== first.bus) throw Error("device changed after dispatch");
    samples.push(last);
    gap=Math.max(gap,last.gapMs);
    const reply=parseReply(frame,count,job.dtype);
    if (reply.dispatchUs > samples[1].sliceMs*1000) throw Error("dispatch over budget");
    return {...reply,workerId,observerId,samples,
      peakTempC:Math.max(...samples.map(s=>s.tempC)), peakPowerW:Math.max(...samples.map(s=>s.powerW))};
  } finally {
    await delay(gap);
    release();
  }
}

// Only the host can reach the dispatch path. Caller-provided telemetry is never accepted.
export async function runTensor(input, options = {backend:"cpu"}) {
  const backend = readBackend(options);
  const job = await runPassiveSlice('cpu', signal => {
    if (signal.aborted) throw Error('input preparation cancelled');
    return snapshotJob(input);
  });
  const start = performance.now();
  const expected = await referencePassive(job);
  const cpuMs = performance.now() - start;
  const {op,dtype,m,n,k,count} = job;
  const base = {op,dtype,m,n,k,gateId,cpuMs,requested:backend};
  const cpu = fallback => ({output:expected, receipt:{...base, backend:"cpu",fallback,
    referenceCells:count,checked:0,maxAbsError:null}});
  if (backend === "cpu") return cpu(false);
  let first;
  try {
    first = observe();
  } catch (err) {
    if (backend === "auto") return cpu("GPU preflight unavailable or refused");
    throw err;
  }
  const {output,...metrics} = await gpuCandidate(job, first);
  const parity = await runPassiveSlice('cpu', signal => {
    if (signal.aborted) throw Error('verification slice cancelled');
    return verifyResult(job,expected,output);
  });
  if (gate.admitTensorCompletionK3(metrics.dispatchUs,metrics.transferUs,count,parity.checked) !== 1)
    throw Error("GPU completion withheld");
  return {output,receipt:{...base,backend:"opencl-scalar",verify:"full",...metrics,...parity}};
}
