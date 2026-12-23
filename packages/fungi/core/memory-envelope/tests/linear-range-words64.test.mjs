import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {compile} from "../../tensor-plugin/wasm/build.mjs";

const root=fileURLToPath(new URL("../../../../../",import.meta.url));
const slide=process.env.SLIDE_ROOT||resolve(root,"..","SLIDE");
const file=fileURLToPath(new URL("../src/linear-range-words64.fungi",import.meta.url));
const check=spawnSync(process.execPath,["galerina.mjs","check",file,"--strict-types","--strict-governance"],
 {cwd:root,encoding:"utf8",timeout:30000});
assert.equal(check.status,0,check.stdout+check.stderr);
const source=readFileSync(file,"utf8");
const built=await compile(source,"linear-range-words64.fungi");
const range=built.exports.linearRangeWords64;
const {checkLinearRange}=await import(pathToFileURL(resolve(slide,"src/linear-memory-bounds.mjs")).href);
const full=1n<<64n,mask=(1n<<32n)-1n;
function words(n){return [n>>32n,n&mask];}
function checkRange(bits,start,length,memory){
 const [sh,sl]=words(start),[lh,ll]=words(length);
 const [mh,ml]=memory===full?[0n,0n]:words(memory);
 const actual=range(bits,sh,sl,lh,ll,mh,ml,Number(memory===full));
 const reference=checkLinearRange({indexType:bits===32?"i32":"i64",start,length,memoryBytes:memory});
 assert.equal(actual,reference.verdict,JSON.stringify([bits,...[start,length,memory].map(String)]));
}

test("unsigned word ranges match SLIDE through the full memory boundary",()=>{
 const points=[0n,1n,65535n,65536n,(1n<<32n)-1n,1n<<32n,
  (1n<<63n)-1n,1n<<63n,full-2n,full-1n];
 const memories=[0n,1n,65536n,1n<<32n,(full-65536n),full];
 let count=0;
 for(const bits of [32,64])for(const memory of memories)
 for(const start of points)for(const length of points){
  checkRange(bits,start,length,memory);
  count++;
 }
 assert.equal(count,1200);
 assert.equal(range(64,0n,0n,0n,0n,0n,0n,1),1);
 checkRange(64,full-1n,1n,full);
 checkRange(64,full-1n,2n,full);
 checkRange(64,full-1n,full-1n,full);
 console.log("unsigned boundary comparisons",count+3);
});

test("deterministic unsigned samples agree with exact ranges",()=>{
 let state=0x123456789abcdef0n;
 function next(){
  state=BigInt.asUintN(64,state*6364136223846793005n+1442695040888963407n);
  return state;
 }
 for(let i=0;i<1000;i++){
  const start=next(),length=next(),memory=(next()/65536n)*65536n;
  checkRange(64,start,length,memory);
 }
});

test("invalid lanes and inconsistent full markers refuse",()=>{
 for(const index of [1,2,3,4,5,6]){
  for(const bad of [-1n,1n<<32n]){
   const args=[64,0n,0n,0n,0n,0n,0n,0];
   args[index]=bad;
   assert.equal(range(...args),-1);
  }
 }
 assert.equal(range(32,0n,0n,0n,0n,0n,0n,1),-1);
 assert.equal(range(64,0n,0n,0n,0n,1n,0n,1),-1);
 assert.equal(range(64,0n,0n,0n,0n,0n,1n,1),-1);
 assert.equal(range(64,0n,0n,0n,0n,0n,0n,2),-1);
 assert.equal(range(0,0n,0n,0n,0n,0n,0n,0),-1);
 const {rangeCarry64:carry,rangeEndWithin64:end}=built.exports;
 assert.equal(carry(-1n),-1n);
 assert.equal(carry(1n<<33n),-1n);
 assert.equal(end(0n,0n,0n,1n,0),-1);
 assert.equal(end(0n,0n,0n,0n,2),-1);
 assert.equal(end(0n,0n,1n,0n,1),-1);
});

test("unsigned module rebuilds deterministically without imports",async()=>{
 const again=await compile(source,"linear-range-words64.fungi");
 assert.deepEqual(again.wasm,built.wasm);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(built.wasm)),[]);
});

const {checkLinearAccess}=await import(pathToFileURL(resolve(slide,"src/linear-memory-bounds.mjs")).href);
function checkAccess(bits,address,offset,width,memory){
 const [ah,al]=words(address),[oh,ol]=words(offset);
 const [mh,ml]=memory===full?[0n,0n]:words(memory);
 const actual=built.exports.linearAccessWords64(bits,ah,al,oh,ol,width,mh,ml,Number(memory===full));
 const expected=checkLinearAccess({indexType:bits===32?"i32":"i64",
  address,staticOffset:offset,width,memoryBytes:memory});
 assert.equal(actual,expected.verdict,JSON.stringify([bits,...[address,offset,width,memory].map(String)]));
}
test("scalar access checks static offsets and widths without wrapping",()=>{
 const points=[0n,1n,65535n,65536n,(1n<<32n)-1n,1n<<32n,
  (1n<<63n)-1n,1n<<63n,full-1n];
 let count=0;
 for(const bits of [32,64])for(const memory of [0n,65536n,1n<<32n,full-65536n,full])
 for(const address of points)for(const offset of points)for(const width of [1n,2n,4n,8n,16n]){
  checkAccess(bits,address,offset,width,memory);
  count++;
 }
 assert.equal(count,4050);
 console.log("scalar access comparisons",count);
});
test("access width and malformed words cannot admit a range",()=>{
 const access=built.exports.linearAccessWords64;
 for(const width of [-1n,0n,3n,17n])assert.equal(access(64,0n,0n,0n,0n,width,0n,65536n,0),-1);
 for(const index of [1,2,3,4]){
  for(const value of [-1n,1n<<32n]){
   const args=[64,0n,0n,0n,0n,1n,0n,65536n,0];
   args[index]=value;
   assert.equal(access(...args),-1);
  }
 }
 assert.equal(access(64,0n,0n,0n,0n,1n,1n,0n,1),-1);
});

const {checkLinearCopy}=await import(pathToFileURL(resolve(slide,"src/linear-memory-bounds.mjs")).href);
test("copy requires both complete ranges, including overlapping and empty ranges",()=>{
 const points=[0n,1n,65535n,65536n,(1n<<32n)-1n,1n<<32n,1n<<63n,full-1n];
 let count=0;
 for(const bits of [32,64])for(const memory of [0n,65536n,1n<<32n,full])
 for(const source of points)for(const destination of points)for(const length of points){
  const [sh,sl]=words(source),[dh,dl]=words(destination),[lh,ll]=words(length);
  const [mh,ml]=memory===full?[0n,0n]:words(memory);
  const actual=built.exports.linearCopyWords64(bits,sh,sl,dh,dl,lh,ll,mh,ml,Number(memory===full));
  const expected=checkLinearCopy({indexType:bits===32?"i32":"i64",source,destination,length,memoryBytes:memory});
  assert.equal(actual,expected.verdict,JSON.stringify([bits,...[source,destination,length,memory].map(String)]));
  count++;
 }
 assert.equal(count,4096);
 console.log("copy range comparisons",count);
});
