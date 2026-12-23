import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const source=readFileSync(new URL("../src/linear-range-words64.fungi",import.meta.url),"utf8");
const {exports:policy}=await compile(source,"linear-range-words64.fungi");

// A closed single-page WebAssembly module with scalar loads and memory.copy.
// Each load drops its result. A trap is the only observed outcome.
function uleb(n){
 const bytes=[];
 do {
  const low=n&127;
  n=Math.floor(n/128);
  bytes.push(low|(n?128:0));
 }while(n);
 return bytes;
}
const section=(id,body)=>[id,...uleb(body.length),...body];
const name=s=>[...uleb(s.length),...Buffer.from(s,"ascii")];
const loads=[];
for(const offset of [0,1,65535,4294967295])for(const [width,opcode,align] of [
 [1,0x2d,0],[2,0x2f,1],[4,0x28,2],[8,0x29,3],
])loads.push({offset,width,opcode,align});
function moduleBytes(){
 const types=[2,0x60,1,0x7f,0,0x60,3,0x7f,0x7f,0x7f,0];
 const funcs=[...uleb(loads.length+1),...loads.map(()=>0),1];
 const exports=[...uleb(loads.length+1)];
 for(let i=0;i<loads.length;i++)exports.push(...name("load"+i),0,...uleb(i));
 exports.push(...name("copy"),0,...uleb(loads.length));
 const code=[...uleb(loads.length+1)];
 for(const {offset,opcode,align} of loads){
  const body=[0,0x20,0,opcode,...uleb(align),...uleb(offset),0x1a,0x0b];
  code.push(...uleb(body.length),...body);
 }
 const copy=[0,0x20,0,0x20,1,0x20,2,0xfc,0x0a,0,0,0x0b];
 code.push(...uleb(copy.length),...copy);
 return Uint8Array.from([0,97,115,109,1,0,0,0,
  ...section(1,types),...section(3,funcs),...section(5,[1,1,1,1]),
  ...section(7,exports),...section(10,code)]);
}
const engine=new WebAssembly.Instance(new WebAssembly.Module(moduleBytes())).exports;
function observe(fn,allow){
 if(allow===1){assert.doesNotThrow(fn);return;}
 assert.throws(fn,WebAssembly.RuntimeError);
}

test("Fungi access bounds agree with actual WebAssembly scalar loads",()=>{
 const addresses=[0n,1n,65527n,65528n,65532n,65534n,65535n,65536n,4294967295n];
 let count=0;
 for(const [i,{offset,width}] of loads.entries())for(const address of addresses){
  const verdict=policy.linearAccessWords64(32,0n,address,0n,BigInt(offset),BigInt(width),0n,65536n,0);
  observe(()=>engine["load"+i](Number(address)),verdict);
  count++;
 }
 assert.equal(count,144);
 console.log("engine scalar checks",count);
});

test("Fungi copy bounds agree with actual WebAssembly memory.copy",()=>{
 const points=[0n,1n,65535n,65536n,65537n,4294967295n];
 let count=0;
 for(const source of points)for(const destination of points)for(const length of points){
  const verdict=policy.linearCopyWords64(32,0n,source,0n,destination,0n,length,0n,65536n,0);
  observe(()=>engine.copy(Number(destination),Number(source),Number(length)),verdict);
  count++;
 }
 assert.equal(count,216);
 console.log("engine copy checks",count);
});
