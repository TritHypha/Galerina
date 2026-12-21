import {isProxy} from "node:util/types";
import {gate} from "./artifacts.mjs";

const ops = ["matmul", "add", "scale", "relu", "softmax", "reduce"];
const types = ["f16", "i8"];
const fields = ["op","dtype","m","n","k","a","b","scale"];

export function requireRecord(value, keys) {
  if (typeof value !== "object" || value === null || isProxy(value) ||
      Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== keys.length)
    throw TypeError("expected exact data record");
  for (const key of keys) {
    const entry = Object.getOwnPropertyDescriptor(value,key);
    if (!entry?.enumerable || !Object.hasOwn(entry,"value")) throw TypeError("missing or unsafe field " + key);
  }
}

export function readBackend(options) {
  requireRecord(options, ["backend"]);
  if (!["cpu","auto","gpu","opencl-scalar"].includes(options.backend)) throw TypeError("invalid backend");
  return options.backend;
}

function lane(x,typeId) {
  if (typeId === 1 ? !(Number.isFinite(x) && Math.f16round(x) === x)
                   : !(Number.isInteger(x) && x >= -128 && x <= 127))
    throw RangeError("unrepresentable input");
  return x;
}
function arrayLength(x) {
  if (isProxy(x) || !Array.isArray(x) || Object.getPrototypeOf(x) !== Array.prototype ||
      x.length > 65536) throw TypeError("expected plain bounded array");
  return x.length;
}
function widen(x,typeId) {
  if (Reflect.ownKeys(x).length !== x.length + 1) throw TypeError("unexpected array properties");
  const out = typeId === 1 ? new Float32Array(x.length) : new Int32Array(x.length);
  for (let i = 0; i < x.length; ++i) {
    const d = Object.getOwnPropertyDescriptor(x, i);
    if (!d?.enumerable || !Object.hasOwn(d,"value")) throw TypeError("missing or unsafe lane");
    out[i] = lane(d.value,typeId);
  }
  return out;
}

// Reject before i32 conversion, including huge integers that would wrap to a valid shape.
function shape(opId,typeId,m,n,k,countA,countB) {
  if (![m,n,k].every(d => Number.isInteger(d) && d >= 1 && d <= 256))
    throw RangeError("invalid tensor dimensions");
  const count = opId === 6 ? m : m*n;
  const result = gate.admitTensorK3(opId,typeId,2,m,n,k,opId === 1 ? k : n,
    opId === 1 || opId === 2 ? n : 0,0,4,countA,countB,count,32,786432);
  if (result !== 1) throw RangeError("tensor withheld (" + result + ")");
  return count;
}

export function snapshotJob(input) {
  requireRecord(input,fields);
  const {op,dtype,m,n,k,a,b,scale} = input;
  const opId = ops.indexOf(op) + 1, typeId = types.indexOf(dtype) + 1;
  const count = shape(opId,typeId,m,n,k,arrayLength(a),arrayLength(b));
  if (op !== "scale" && scale !== 1) throw RangeError("unused scale must be 1");
  return {op,dtype,m,n,k,opId,typeId,count,scale:lane(scale,typeId),a:widen(a,typeId),b:widen(b,typeId)};
}

// The pinned pure plan supplies integer lanes. Fractional half inputs use the host API.
export function planInput(module) {
  const [opId,typeId,m,n,k,scale] = Array.from({length:6},(_,i)=>module.tensorPlan(i));
  const lenA = m * (opId === 1 ? k : n);
  const lenB = opId === 1 ? k*n : opId === 2 ? m*n : 0;
  shape(opId,typeId,m,n,k,lenA,lenB);
  const data = (id,length) => Array.from({length},(_,i)=>module.tensorElement(id,i));
  return {op:ops[opId-1],dtype:types[typeId-1],m,n,k,scale,a:data(0,lenA),b:data(1,lenB)};
}
