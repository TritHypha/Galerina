// Compare the host's private digest with the original row-wise encoding.
// An isolated test import exposes the existing function only for this fixture.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {DatabaseSync} from "node:sqlite";

const target=new URL("../../host/owner.mjs?charge-history",import.meta.url);
const hooks=registerHooks({load(url,ctx,next){
 if(url!==target.href)return next(url,ctx);
 const source=readFileSync(target,"utf8")+"\nexport {pairProof};\n";
 return {format:"module",source,shortCircuit:true};
}});
const {pairProof}=await import(target.href);
hooks.deregister();

function fixture(t){
 const db=new DatabaseSync(":memory:");
 t.after(()=>db.close());
 db.exec(`ATTACH DATABASE ':memory:' AS issuer;
 CREATE TABLE controller(id,epoch,cap,slots);
 CREATE TABLE issuer.head(id,epoch,store,journal_state);
 CREATE TABLE issuer.anchors(epoch,allocation,path,identity,count,digest,content,bytes);
 CREATE TABLE charges(epoch INTEGER,allocation INTEGER,generation INTEGER,bytes INTEGER,cost INTEGER,state INTEGER);
 CREATE TABLE ledger_proof(id,digest);
 CREATE TABLE issuer.ledger_proof(id,digest);
 INSERT INTO controller VALUES(1,7,8192,2);
 INSERT INTO issuer.head VALUES(1,7,'fixture','SEALED');
 INSERT INTO issuer.anchors VALUES(7,2,'journal','file',0,'origin','empty',0);
 INSERT INTO ledger_proof VALUES(1,'');
 INSERT INTO issuer.ledger_proof VALUES(1,'');`);
 const writer=db.prepare("INSERT INTO charges VALUES(?,?,?,?,?,?)");
 const reads={arrays:0,sizes:[]};
 const traced={
  get isTransaction(){return db.isTransaction;},
  prepare(sql){
   const statement=db.prepare(sql);
   if(!/FROM main[.]charges/i.test(sql))return statement;
   return {
    all(){reads.arrays+=1;return statement.all();},
    get(){
     const batch=statement.get();
     reads.sizes.push(batch.n);
     return batch;
    }
   };
  }
 };
 const proof=pairProof(traced,"fixture","issuer");
 const stored=()=>[db.prepare("SELECT digest FROM ledger_proof").get().digest,
  db.prepare("SELECT digest FROM issuer.ledger_proof").get().digest];
 function original(){
  const rows=db.prepare(`SELECT json_array(epoch,allocation,generation,bytes,cost,state) AS line
    FROM charges ORDER BY epoch,allocation,generation`).all();
  const h=createHash("sha256").update(JSON.stringify(["owner-pair-v1","fixture","issuer"]));
  const parts=[[[7,8192,2]],[[7,"fixture","SEALED"]],[[7,2,"journal","file",0,"origin","empty",0]]];
  for(const [i,section] of parts.entries()){
   h.update("\n"+i+"/1\n"+JSON.stringify(section[0]));
  }
  h.update("\n3/"+rows.length);
  for(const {line} of rows)h.update("\n"+line);
  return h.digest("hex");
 }
 function verify(){
  const expected=original();
  db.exec("BEGIN IMMEDIATE");
  assert.equal(proof.persist(),1);
  db.exec("COMMIT");
  assert.deepEqual(stored(),[expected,expected]);
  assert.equal(proof.observe(),1);
  return expected;
 }
 function refuse(){
  const prior=stored();
  assert.equal(proof.observe(),0);
  db.exec("BEGIN IMMEDIATE");
  assert.equal(proof.persist(),-1);
  assert.deepEqual(stored(),prior);
  db.exec("ROLLBACK");
  return -1;
 }
 return {db,writer,proof,verify,refuse,reads};
}

test("M08 history preserves original proof bytes through capacity and rejects overflow",t=>{
 const {db,writer,verify,refuse,proof,reads}=fixture(t);
 db.exec("PRAGMA reverse_unordered_selects=ON");
 verify();
 const checkpoints=new Set([1,2,3,17,127,128,129,255,256,512,1024,2048,4095,4096]);
 for(let i=1;i<=4096;i++){
  const k=(2039*i)%4096;
  writer.run(1+(k%8),1+((k>>3)%16),1+(k>>7),k+1,4096,1+k%5);
  if(!checkpoints.has(i))continue;
  verify();
  continue;
 }
 for(const field of ["epoch","allocation","generation","bytes","cost","state"]){
  db.exec("SAVEPOINT changed");
  db.exec("UPDATE charges SET "+field+"="+field+"+1 WHERE rowid=4096");
  assert.equal(proof.observe(),-1,field);
  db.exec("ROLLBACK TO changed; RELEASE changed");
  assert.equal(proof.observe(),1);
 }
 writer.run(100,1,1,1,4096,1);
 assert.equal(refuse(),-1);
 assert.equal(reads.arrays,0,"no per-charge result arrays");
 assert.deepEqual([...new Set(reads.sizes)],[0,...checkpoints,4097]);
 return;
});

test("M08 history preserves exact wide integer bytes and withholds malformed evidence",t=>{
 const {db,writer,verify,refuse}=fixture(t);
 const low=-(1n<<63n), high=(1n<<63n)-1n;
 writer.run(low,low,low,low,low,low);
 writer.run(high,high,high,high,high,high);
 verify();
 for(const field of ["epoch","allocation","generation","bytes","cost","state"]){
  for(const value of ["invalid",1.5,Buffer.from("invalid")]){
   const st=db.prepare("UPDATE charges SET "+field+"=? WHERE rowid=2");
   assert.equal(st.run(value).changes,1);
   assert.equal(refuse(),-1);
   assert.equal(st.run(high).changes,1);
  }
 }
 verify();
 return;
});
