// Isolated fault injector. Only this short-lived process changes its fs calls.
import fs from "node:fs";
import {syncBuiltinESMExports} from "node:module";
import {join} from "node:path";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createAccessPort,createOwner} from "../../host/owner.mjs";

const [kind,root,raw]=process.argv.slice(2,5);
if(!root||!raw||raw.length>4096)process.exit(86);
const inputs=JSON.parse(raw);
// Stop exactly after the new anchor has been reread and before sealing.
if(kind==="after-anchor"){
 const prepare=DatabaseSync.prototype.prepare;
 DatabaseSync.prototype.prepare=function(sql,...args){
  const stmt=prepare.call(this,sql,...args);
  if(sql.startsWith("UPDATE issuer.head SET journal_state='SEALED'"))
   return {run:()=>process.exit(87)};
  return stmt;
 };
}
const port=createAccessPort(join(root,"ledger"),{...inputs.profile,expires:Date.now()+30000},0);
const owner=createOwner(join(root,"journal"),1,1,1,port);
const sibling=createOwner(join(root,"other"),1,2,1,port);
const request={...inputs.fields,...owner.handle(),bytes:1,generation:2};
const other={...inputs.fields,...sibling.handle(),bytes:1};
const proof={...inputs.acl,...sibling.handle()};
if(kind==="prior")assert.equal(owner.consume(request),-1);
const write=fs.writeSync;
const sync=fs.fsyncSync;
let reached=0;
fs.writeSync=(fd,b,...args)=>{
 if(!Buffer.isBuffer(b)||!b.toString("utf8",0,14).startsWith('{"sequence":'))return write(fd,b,...args);
 reached++;
 if(kind==="before"||kind==="prior")return process.exit(81);
 if(kind==="zero")return 0;
 if(kind==="short")return write(fd,b.subarray(0,8));
 const n=write(fd,b,...args);
 if(kind==="after-write")return process.exit(82);
 return n;
};
fs.fsyncSync=fd=>{
 sync(fd);
 if(kind==="after-sync"&&reached===1)return process.exit(83);
 return;
};
syncBuiltinESMExports();
assert.equal(owner.consume(request),-1);
assert.equal(reached,1);
if(kind==="recorded"){
 assert.equal(owner.anchor().count,1);
 process.exit(84);
}
assert.equal(port.decide(sibling,other,proof).exit,-1);
assert.equal(port.inspect().exit,-1);
process.exit(85);
