import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {checkedWorker, digest, loadModule, workerId} from "../artifacts.mjs";
import {snapshotJob} from "../input.mjs";
import {decodeSample, parseReply} from "../gpu.mjs";
import {runExample, runTensor} from "../index.mjs";

const simple = {op:"relu", dtype:"i8", m:1, n:2, k:1, a:[-128,127], b:[], scale:1};
const sample = "NVIDIA GeForce RTX 2060, 00000000:01:00.0, 115.00, 190.00, 35.32, 48, 23, 5022" +
  ", Not Active".repeat(5);
const temps = "    GPU Slowdown Temp : 90 C\r\n";

test("pinned pure plan runs through gate and CPU", async () => {
  assert.throws(()=>loadModule("unlisted"));
  const {output,receipt} = await runExample();
  assert.deepEqual([...output],[19,22,43,50]);
  assert.equal(receipt.backend,"cpu");
  assert.equal(receipt.checked,0);
  assert.equal(receipt.referenceCells,4);
});

test("both manifests bind every declared source and binary", () => {
  const read = path => readFileSync(new URL("../"+path,import.meta.url));
  const native = JSON.parse(read("native/manifest.json"));
  assert.equal(native.artifacts["worker.exe"],workerId);
  assert.equal(digest(readFileSync(checkedWorker())),workerId);
  for (const [file,id] of Object.entries(native.artifacts)) assert.equal(digest(read("native/"+file)),id,file);
  for (const [file,info] of Object.entries(JSON.parse(read("manifest.json")).artifacts)) {
    assert.equal(read(file).length,info.bytes);
    assert.equal(digest(read(file)),info.sha256,file);
  }
});

test("reject malformed and wrapping inputs before attempting an accelerator", async () => {
  for (const bad of [
    {a:[1,128]},{a:[-129,2]},{a:[0.1,0]},{a:[true,1]},{a:[null,1]},{a:["1",2]},
    {a:[NaN,0]},{a:[1,Infinity]},{a:new Int8Array(2)},{a:[,1]},{a:new Array(65537)},
    {b:[1]},{n:0},{k:2},{m:2**32+1},{n:2n},{m:256.1},{m:257},{m:"1"},
    {op:"softmax"},{op:1},{op:"unknown"},{dtype:"f32"},{dtype:"i32"},{dtype:null},
    {dtype:"f16",a:[0,0.1]},{dtype:"f16",a:[0,65505]},{dtype:"f16",a:[0,2**-25]},
    {op:"scale",scale:128},{scale:0},{op:"scale",dtype:"f16",scale:Infinity},
    {stride:2},{a:Object.assign([0,1],{extra:0})},{[Symbol()]:1}
  ]) await assert.rejects(runTensor({...simple,...bad},{backend:"gpu"}),e=>e instanceof TypeError || e instanceof RangeError);
  for (const options of [null,{backend:"sim"},{backend:"gpu",tempC:5},{backend:"cpu",extra:1}])
    await assert.rejects(runTensor(simple,options),TypeError);
});

test("no getters, proxies, hidden fields or mutable backing stores cross the host boundary", () => {
  let calls = 0;
  const getter = {get(){ ++calls; return 1; },enumerable:true};
  for (const input of [
    new Proxy(simple,{get(){++calls;}}),{...simple,a:new Proxy([1,2],{get(){++calls;}})},
    Object.defineProperty({...simple},"m",getter),Object.defineProperty({...simple},"hidden",{value:0}),
    {...simple,a:Object.defineProperty([1,2],"0",getter)}
  ]) assert.throws(()=>snapshotJob(input),TypeError);
  assert.equal(calls,0);
  const input = {...simple,a:[1,2]};
  const copy = snapshotJob(input);
  input.a[0] = -1;
  assert.equal(copy.a[0],1);
});

test("accept half subnormals, largest finite lanes and an exactly full i8 arena", async () => {
  const small = await runTensor({...simple,dtype:"f16",a:[2**-24,65504]});
  assert.deepEqual([...small.output],[2**-24,65504]);
  const large = await runTensor({...simple,op:"add",m:256,n:256,a:Array(65536).fill(127),b:Array(65536).fill(127)});
  assert.equal(large.output.length,65536);
  assert.ok(large.output.every(x=>x===254));
});

test("a failed telemetry probe withholds forced GPU and records explicit auto fallback", () => {
  const probe = 'import {runExample} from "./index.mjs";' +
    'import assert from "node:assert/strict";process.env.SystemRoot="invalid";' +
    'await assert.rejects(runExample({backend:"gpu"}),/system directory|requires Windows/);' +
    'const r=await runExample({backend:"auto"});assert.equal(r.receipt.backend,"cpu");' +
    'assert.ok(r.receipt.fallback);assert.deepEqual([...r.output],[19,22,43,50]);';
  const sub = spawnSync(process.execPath,["--input-type=module","-e",probe],
    {cwd:new URL("../",import.meta.url),encoding:"utf8",windowsHide:true,timeout:5000});
  assert.equal(sub.status,0,sub.stderr);
});

test("GPU observations require one supported device, a fresh complete sample and inactive flags", () => {
  assert.equal(decodeSample(sample,temps,2000).bus,1);
  for (const row of [
    "",sample+"\n"+sample,sample.replace("2060","2070"),sample.replace("01:00","0g:00"),
    sample.replace("35.32","N/A"),sample.replace("48","70"),sample.replace("115.00","115.01"),
    sample.replace("Not Active","Active"),sample.replace("Not Active","N/A"),
    sample.replace("5022","1087"),sample.replace("23,","66,"),sample.replace("35.32","0")
  ]) assert.throws(()=>decodeSample(row,temps,8));
  for (const age of [2001,Infinity,-1,1.2]) assert.throws(()=>decodeSample(sample,temps,age));
  for (const t of ["",temps+temps,temps.replace("90","89")]) assert.throws(()=>decodeSample(sample,t,10));
});

test("reply wire format is length bounded, little endian and strict about timings", () => {
  const frame = Buffer.from("DONE 2 3\n\xff\xff\xff\xff","latin1");
  assert.equal(parseReply(frame,1,"i8").output[0],-1);
  for (const bad of [frame.subarray(1),frame.subarray(0,-1),Buffer.concat([frame,frame]),
    Buffer.from("DONE -1 3\n1234"),Buffer.from("DONE 0 0\n1234"),Buffer.from("DONE 999999999 1\n1234")])
    assert.throws(()=>parseReply(bad,1,"i8"));
});
