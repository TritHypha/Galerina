import {createHash,createPublicKey,createPrivateKey,verify,sign,createCipheriv,createDecipheriv} from "node:crypto";
import {blake3} from "@noble/hashes/blake3.js";

export function reference(op,data,key,iv,tag){
 switch(op){
 case 1:return createHash("sha256").update(data).digest();
 case 2:return Buffer.from(blake3(data));
 case 3:{
  const der=Buffer.concat([Buffer.from("302a300506032b6570032100","hex"),key]);
  return Buffer.of(+verify(null,data,createPublicKey({key:der,format:"der",type:"spki"}),tag));
 }
 case 4:{
  const der=Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),key]);
  try{return sign(null,data,createPrivateKey({key:der,format:"der",type:"pkcs8"}));}
  finally{der.fill(0);}
 }
 case 5:{
  const c=createCipheriv("aes-256-gcm",key,iv);
  return Buffer.concat([c.update(data),c.final(),c.getAuthTag()]);
 }
 case 6:{
  const c=createDecipheriv("aes-256-gcm",key,iv,{authTagLength:16});
  c.setAuthTag(tag);
  const plain=c.update(data);
  try{c.final();return plain;}catch{plain.fill(0);throw Error("authentication");}
 }
 default:throw Error("algorithm");
 }
}
