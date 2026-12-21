import {createHash} from "node:crypto";
export const hash=b=>createHash("sha256").update(b).digest();
export function record(codec,raw,payload){
 const h=Buffer.alloc(80);
 h.write("GIO1");h.writeUInt32LE(codec,4);h.writeUInt32LE(raw.length,8);
 h.writeUInt32LE(payload.length,12);hash(raw).copy(h,16);hash(payload).copy(h,48);
 return Buffer.concat([h,payload,Buffer.from("END1")]);
}
export function parse(codec,b){
 if(b.length<85||b.toString("latin1",0,4)!=="GIO1"||b.toString("latin1",b.length-4)!=="END1"||
    b.readUInt32LE(4)!==codec||b.readUInt32LE(12)!==b.length-84)throw Error("frame");
 const raw=b.readUInt32LE(8),payload=b.subarray(80,-4);
 if(!raw||raw>65536||!hash(payload).equals(b.subarray(48,80)))throw Error("integrity");
 return {payload,raw,digest:b.subarray(16,48)};
}
