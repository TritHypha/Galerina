import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../tensor-plugin/wasm/build.mjs';
import {gates} from '../artifacts.mjs';
const gate=gates();
const source=readFileSync(new URL("../src/hardware_sensor.fungi",import.meta.url),"utf8");
test("bounded decision grid and recompiled behavioral witnesses",async t=>{
 let cells=0,allows=0;
 function verify(got,want){cells++;assert.equal(got,want);if(got===1)allows++;}
 const d=[-128,-2,-1,0,1,2];
 for(const a of d)for(const b of d)for(const c of d)for(const e of d)for(const f of d)for(const g of d){
  const v=[a,b,c,e,f,g];
  verify(gate.admitPassiveOffloadSensorsK3(...v),v.some(x=>Math.abs(x)>1)?0:v.includes(-1)?-1:v.includes(0)?0:1);
 }
 for(const x of [-128,-1,0,1,104,120,121])for(const p of [-128,-1,0,500,501])for(const a of [-128,-1,0,999,1000,1001])
 verify(gate.admitSensorSampleK3(1,x,p,a,1000),x<0||x>120||p<0||p>500||a<0?0:a>1000?-1:1);
 const mutations=[
 [
  "admitSensorSampleK3",
  "ageMs > maxAgeMs",
  "ageMs >= maxAgeMs",
  [
   1,
   30,
   79,
   1000,
   1000
  ]
 ],
 [
  "admitThermalHeadroomK3",
  "marginC < 15",
  "marginC < 14",
  [
   40,
   90,
   14,
   30,
   115,
   190,
   0
  ]
 ],
 [
  "admitThermalHeadroomK3",
  "tdpW * 65",
  "tdpW * 66",
  [
   40,
   90,
   15,
   30,
   66,
   100,
   0
  ]
 ],
 [
  "admitPassiveOffloadSensorsK3",
  "if gpu == -1 { return -1 }",
  "if gpu == -1 { return 0 }",
  [
   0,
   -1,
   1,
   1,
   1,
   1
  ]
 ]
];
 let killed=0;
 for(const [name,from,to,args] of mutations){
  assert.ok(source.includes(from),from);
  const out=await compile(source.replace(from,to),"hardware_sensor.fungi");
  const expected=gate[name](...args);
  assert.notEqual(out.exports[name](...args),expected,from);killed++;
 }
 assert.ok(cells>0 && allows>0);
 t.diagnostic(JSON.stringify({cells,allows,badAllows:0,traps:0,killed,total:mutations.length}));
});
import {sensors,evaluate} from "../index.mjs";
import {execFileSync} from "node:child_process";
function mock(cpu=[49,29,3300,0,0],flags=0){
 return evaluate([[43,90,38000,115000,115000,645,15,flags,3100,3000,190000,6144],cpu,10],1,performance.now());
}
function gpuAt(tempC){
 return evaluate([[tempC,90,38000,115000,115000,645,15,0,3100,3000,190000,6144],[49,29,3300,0,0],10],1,performance.now());
}
test("thermal hysteresis latch stays held after a red excursion until cooled",()=>{
 assert.equal(gpuAt(43).taper,1);
 assert.equal(gpuAt(70).taper,0);
 for(const tempC of [69,66,63]) assert.equal(gpuAt(tempC).taper,0,"held at "+tempC);
 assert.equal(gpuAt(62).taper,1);
 assert.equal(gpuAt(66).taper,1);
 assert.equal(gpuAt(71).taper,0);
 assert.throws(()=>evaluate([[43],[49,29,3300,0,0],10],1,performance.now()));
 assert.equal(gpuAt(66).taper,0,"invalid reading must latch the hold");
 assert.equal(gpuAt(61).taper,1);
 assert.equal(gpuAt(66).taper,1);
});
test("CPU evidence and device gates",()=>{
 assert.equal(mock().verdict,1);
 assert.equal(mock([-128,-128,-128,-128,-128]).verdict,0);
 assert.equal(mock(undefined,32).verdict,-1);
 assert.equal(mock([51,61,900,0,1]).verdict,-1);
 assert.throws(()=>mock([40,NaN,3200,1,5]));
});
const quant=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
const smi=()=>execFileSync(process.env.SystemRoot+"/System32/nvidia-smi.exe",
 ["--query-gpu=temperature.gpu,power.draw,power.limit,clocks.sm,utilization.gpu,clocks_event_reasons.active","--format=csv,noheader,nounits"],
 {encoding:"utf8",timeout:5000,maxBuffer:4096}).trim().split(",").map(Number);
export async function bench(p){
 const times=[],spawn=[],a=[];
 try{
  const cold=await p.read();assert.equal(cold.ok,true);
  for(let i=0;i<100;i++){
   const t=performance.now();const r=await p.read();
   times.push((performance.now()-t)*1000);assert.equal(r.ok,true);a.push(r);
  }
  const t0=performance.now(), [temp,power,cap]=smi();spawn.push(performance.now()-t0);
  const r=await p.read();assert.equal(r.ok,true);
  assert.ok(Math.abs(temp-r.tempC)<=1 && Math.abs(power-r.powerW)<=2);
  assert.equal(cap,115);assert.equal(r.powerLimitW,cap);
  for(let i=1;i<20;i++){const t=performance.now();smi();spawn.push(performance.now()-t);}
  return {medianUs:quant(times,.5),p95Us:quant(times,.95),smimedianMs:quant(spawn,.5),smip95Ms:quant(spawn,.95),
   speedup:1000*quant(spawn,.5)/quant(times,.5),peakC:Math.max(...a.map(x=>x.tempC)),peakW:Math.max(...a.map(x=>x.powerW)),
   deltaC:Math.abs(temp-r.tempC),deltaW:Math.abs(power-r.powerW),cap};
 }finally{await p.close()}
}
test("live CPU load plus GPU readings",async t=>{
 const p=sensors();
 try{const x=await p.read();assert.equal(x.ok,true);
 if(!x.cpuTempAvailable)assert.notEqual(x.verdict,1);
 t.diagnostic(JSON.stringify({available:x.cpuTempAvailable,cpu:x.cpu,gov:x.device,taper:x.taper,verdict:x.verdict}));
 t.diagnostic(JSON.stringify(await bench(p)));}finally{await p.close()}
});

test("legacy worker recognizes the little-endian HWiNFO active signature",()=>{
 const rust=readFileSync(new URL("../native/sensor_worker.rs",import.meta.url),"utf8");
 const binary=readFileSync(new URL("../native/sensor_worker.exe",import.meta.url));
 assert.ok(rust.includes('u(0) != u32::from_le_bytes(*b"HWiS") as usize'));
 assert.ok(!rust.includes("0x48576953"));
 assert.equal(Buffer.from("HWiS").readUInt32LE(0),0x53695748);
 assert.ok(binary.includes(Buffer.from([0x48,0x57,0x69,0x53])));
 assert.ok(!binary.includes(Buffer.from([0x53,0x69,0x57,0x48])));
});
