import {randomFillSync} from "node:crypto";
import {isProxy,isSharedArrayBuffer,isFloat32Array,isInt32Array} from "node:util/types";
import {loadModule} from "./artifacts.mjs";
import {requireRecord} from "./input.mjs";
import {verifyResult} from "./cpu.mjs";

export const admission = loadModule("matrix");
const memory = loadModule("memory_envelope");
const exact = loadModule("exact");
const typed = Object.getPrototypeOf(Float32Array.prototype);
const get = (prop,x)=>Object.getOwnPropertyDescriptor(typed,prop).get.call(x);

function own(input, count, float) {
  const Wide=float?Float32Array:Int32Array;
  let x;
  if (isProxy(input)) throw TypeError("proxy input");
  if (Array.isArray(input)) {
    if (input.length!==count || Object.getPrototypeOf(input)!==Array.prototype ||
        Reflect.ownKeys(input).length!==count+1) throw TypeError("malformed lanes");
    x=new Wide(count);
    for(let i=0;i<count;i++){
      const d=Object.getOwnPropertyDescriptor(input,i);
      if (!d?.enumerable || !Object.hasOwn(d,"value") || !Number.isFinite(d.value) ||
          (x[i]=d.value)!==d.value) throw TypeError("invalid input lane");
    }
  } else {
    if (!(float?isFloat32Array:isInt32Array)(input) || Object.getPrototypeOf(input)!==Wide.prototype ||
        get("length",input)!==count || get("byteOffset",input)!==0) throw TypeError("invalid storage");
    const raw=get("buffer",input);
    if(isSharedArrayBuffer(raw) || raw.resizable || raw.byteLength!==count*4) throw TypeError("unowned view");
    x=new Wide(input);
  }
  for(let i=0;i<count;i++){
    const tick=x[i]*(float?8:1);
    if(!Number.isInteger(tick)||tick< -128||tick>127) throw RangeError("outside exact grid");
  }
  return x;
}

export function prepare(input, jobs=1, mode=1) {
  requireRecord(input,["op","dtype","m","n","k","a","b","scale"]);
  const {op,dtype,m,n,k,scale}=input;
  if (op!=="matmul" || scale!==1 || !["i8","f16"].includes(dtype) ||
    ![m,n,k].every(x=>Number.isInteger(x) && x>=16 && x<=512 && x%16===0) ||
    !Number.isInteger(jobs) || jobs<1 || jobs>4 || ![1,2].includes(mode)) throw RangeError("invalid matrix request");
  const float=dtype==="f16", kind=float?1:2;
  const check=grid=>admission.admitMatrixK3(kind,m,n,k,m*k,k*n,m*n,jobs,mode,grid);
  const bytes=4*(m*k+k*n+m*n);
  if (memory.k3MemChunk(bytes,0,3145728,0,1,1)!==1 ||
      memory.k3MemEnvelope(bytes*jobs,12582912,m*n*k*jobs,536870912,jobs,4,1)!==1)
    throw RangeError("shape or envelope withheld");
  const a=own(input.a,m*k,float);
  const b=own(input.b,k*n,float);
  if (check(1)!==1) throw Error("matrix withheld");
  return {op,dtype,m,n,k,scale,a,b,kind,mode,count:m*n};
}

export function pack(job){
  const {kind,m,n,k,a,b}=job;
  const Packed=kind===1 ? Float16Array : Int8Array;
  const left=new Packed(a);
  const right=new Packed(n*k);
  // The PTX B fragment uses column-major packing.
  for(let j=0;j<n;j++) for(let i=0;i<k;i++) right[j*k+i]=b[i*n+j];
  return [Buffer.from(left.buffer,0,m*k*Packed.BYTES_PER_ELEMENT),Buffer.from(right.buffer)];
}

// Trusted, synchronous SIMD multiplication. Simultaneously live snapshots never
// share this memory with the native worker. Return an owned copy, then zero it.
export function simdReference(job) {
  const {kind,m,n,k,a,b}=job;
  if(![m,n,k].every(d=>Number.isInteger(d)&&d>=16&&d<=512&&d%16===0) ||
     a.length!==m*k || b.length!==k*n || ![1,2].includes(kind)) throw RangeError("invalid SIMD shape");
  const Wide=kind===1?Float32Array:Int32Array;
  const buf=exact.memory.buffer;
  try{
    new Wide(buf,0,m*k).set(a);
    new Wide(buf,1048576,k*n).set(b);
    exact[kind===1?"f32":"i32"](m,n,k);
    return new Wide(buf,2097152,m*n).slice();
  } finally { new Uint8Array(buf).fill(0); }
}

// Bounded integer arithmetic, including dyadic half inputs scaled by eight.
// Each projection evaluates A*(B*r) and C*r exactly. Four independent 18-bit
// coordinates give a false-accept bound of 2^-72 for a fixed wrong candidate.
function projections(job,c) {
  const {a,b,m,n,k,kind}=job, scale=kind===1?8:1;
  const r=new Uint32Array(n), br=new Float64Array(k);
  for(let round=0;round<4;round++){
    randomFillSync(r);
    for(let j=0;j<n;j++) r[j]&=0x3ffff;
    for(let i=0;i<k;i++){
      let s=0;
      for(let j=0;j<n;j++) s+=b[i*n+j]*scale*r[j];
      br[i]=s;
    }
    for(let i=0;i<m;i++){
      let left=0,right=0;
      for(let j=0;j<k;j++) left+=a[i*k+j]*scale*br[j];
      for(let j=0;j<n;j++) right+=c[i*n+j]*scale*scale*r[j];
      if(left!==right) throw Error("Freivalds mismatch");
    }
  }
}

export function verifyMatrix(job,out) {
  const {mode,kind,k,count}=job, factor=kind===1?64:1;
  const brand=kind===1?isFloat32Array:isInt32Array;
  if(!brand(out) || get("length",out)!==count) throw Error("matrix result length");
  for(let i=0;i<count;i++){
    const v=out[i]*factor;
    if(!Number.isInteger(v)||Math.abs(v)>k*16384) throw Error("matrix result bounds");
  }
  const start=performance.now();
  if(mode===2) projections(job,out);
  const projectionMs=mode===2?performance.now()-start:0;
  const parity=verifyResult(job,simdReference(job),out);
  return {...parity,projectionMs,bounded:count,rounds:mode===2?4:0,bits:mode===2?18:0};
}
