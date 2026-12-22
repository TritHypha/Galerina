import {test} from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdtempSync,appendFileSync} from "node:fs";
import {createOwner,createAccessPort,beginReservationReview as begin,finishReservationReview as finish} from "../../host/owner.mjs";

const base=Object.freeze({
 classToken:1,consumed:0,childMem:16,parentMem:16,fuel:12,parentFuel:12,
 steps:2,parentSteps:2,cancel:0,worker:0,cleanupDone:1,wipeTick:1,
 releaseTick:2,tracked:1,amount:1,maxCopy:2,stuckBytes:0,retainedBytes:1,
 retainedHandles:1,maxBytes:2,maxHandles:2,leases:0,nowTick:1,deadline:2,
 restart:1,resetRef:0,eraseProven:1,aliasExpired:0,consumedCount:1,consumedLimit:1,
 quarantineBytes:1,quarantineLimit:1,pureToken:1,clockClass:-1,declared:1,hi:0,
 lo:1,sign:1,index:2,length:2,limit:4,cli:1,
 op:0,reply:1,evidence:1
});
const grant=Object.freeze({op:0,grant:1,complete:1,current:1,authoritative:1,applicable:1,effectAuth:1});

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),"owner-reference-"));
 const profile={page:4096,cap:131072,applicable:131072,outside:0,slots:2,measured:1,expires:Date.now()+55000};
 const db=join(root,"ledger");
 const port=createAccessPort(db,profile,0);
 const file=join(root,"journal");
 const owner=createOwner(file,1,4,1,port);
 t.after(()=>{owner.close();port.close();return;});
 function issue(bytes=65536,steps=8){
  const h=owner.handle();
  const row=port.decide(owner,{...base,...h,bytes,steps,parentSteps:8},{...grant,...h});
  assert.equal(row.exit,1);
  return row.ticket;
 }
 return {port,issue,owner,profile,db,file};
}

test("M03 reservation review reads the exact extent, stays one-use and confers no grant",t=>{
 const {port,issue,owner}=fixture(t);
 const ticket=issue(65432,7);
 const snapshot=port.inspect();
 const read=begin(port,ticket);
 assert.deepEqual(read,{exit:1,owner:1,allocation:4,generation:1,bytes:65432,steps:7,operation:0});
 assert.equal(Object.isFrozen(read),true);
 assert.equal(owner.handle().generation,2);
 assert.equal(begin(port,ticket).exit,-1);
 assert.equal(finish(port,ticket,{...read}).exit,-1);
 assert.deepEqual(finish(port,ticket,read),{exit:1,memory:1});
 assert.deepEqual(finish(port,ticket,read),{exit:-1,memory:-1});
 assert.equal(begin(port,ticket).exit,-1);
 assert.equal(port.run(ticket,"unverified",read).reason,"AUTHORITY");
 assert.deepEqual(port.inspect(),snapshot);
 assert.equal(port.cancel(ticket).exit,1);
 return;
});

test("M03 equal triples from separate ledgers cannot finish each other's review",t=>{
 const a=fixture(t),b=fixture(t);
 const x=a.issue(),y=b.issue();
 assert.equal(begin(a.port,y).exit,-1);
 const left=begin(a.port,x),right=begin(b.port,y);
 assert.deepEqual(left,right);
 assert.equal(finish(a.port,x,right).exit,-1);
 assert.equal(finish(b.port,x,left).exit,-1);
 assert.equal(finish(a.port,x,left).exit,1);
 assert.equal(finish(b.port,y,right).exit,1);
 assert.equal(a.port.cancel(x).exit,1);
 assert.equal(b.port.cancel(y).exit,1);
 return;
});

test("M03 replacing a generation while verification yields cannot revive an old binding",async t=>{
 const {port,issue}=fixture(t);
 const old=issue(),read=begin(port,old);
 const pending=Promise.resolve().then(()=>finish(port,old,read));
 assert.equal(port.cancel(old).exit,1);
 const fresh=issue();
 const current=begin(port,fresh);
 assert.equal(current.generation,2);
 assert.deepEqual(await pending,{exit:-1,memory:-1});
 assert.equal(finish(port,fresh,read).exit,-1);
 assert.equal(finish(port,fresh,current).exit,1);
 assert.equal(port.cancel(fresh).exit,1);
 return;
});

test("M03 a newer epoch withholds the old comparison and retains the quarantine",t=>{
 const {port,issue,profile,db}=fixture(t);
 const ticket=issue(),read=begin(port,ticket);
 const next=createAccessPort(db,profile,1);
 t.after(()=>next.close());
 assert.deepEqual(finish(port,ticket,read),{exit:-1,memory:0});
 assert.equal(finish(port,ticket,read).exit,-1);
 assert.equal(next.inspect().quarantined,1);
 assert.equal(next.inspect().used,65536);
 return;
});

test("M03 verify the journal again on return",t=>{
 const {port,issue,file}=fixture(t);
 const ticket=issue(),read=begin(port,ticket);
 assert.equal(read.exit,1);
 appendFileSync(file,"changed");
 assert.deepEqual(finish(port,ticket,read),{exit:-1,memory:-1});
 assert.equal(begin(port,ticket).exit,-1);
 return;
});

test("M03 no fabricated port, copied ticket or closed owner can supply an observation",t=>{
 const {port,issue,owner}=fixture(t);
 const ticket=issue();
 let accesses=0;
 const fake=new Proxy({},{get(){accesses++;return 1;}});
 assert.equal(begin(fake,ticket).exit,-1);
 assert.deepEqual(finish(fake,ticket,fake),{exit:-1,memory:0});
 assert.equal(begin(port,{...ticket}).exit,-1);
 assert.equal(begin(port,fake).exit,-1);
 assert.equal(accesses,0);
 const read=begin(port,ticket);
 assert.equal(owner.close(),1);
 assert.deepEqual(finish(port,ticket,read),{exit:-1,memory:0});
 assert.equal(port.cancel(ticket).exit,1);
 return;
});
