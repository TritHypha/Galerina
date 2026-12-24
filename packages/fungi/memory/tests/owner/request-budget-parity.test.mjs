import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildBudget} from "../../wasm/budget.mjs";

test("linked page debit agrees with whole-request accounting at capacity boundaries",async()=>{
 const bytes=await buildBudget();
 assert.deepEqual(bytes,readFileSync(new URL("../../wasm/owner_budget.wasm",import.meta.url)));
 const gate=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const page=4096;
 let cases=0;
 for(const cap of [page,3*page,67108864])
 for(const held of [0,page,cap-page,cap,cap+page])
 for(const requested of [1,page-1,page,page+1,cap-1,cap,cap+1])
 for(const active of [0,1]){
  const cost=Number((BigInt(requested)+4095n)/4096n*4096n);
  const debit=gate.ownerDebitK3(requested,page,held,cap,active,2,1,1);
  const whole=gate.requestMemoryK3(cap,held,cost,0,0,0,1,1);
  const expected=BigInt(held)+BigInt(cost)<=BigInt(cap)?1:-1;
  assert.equal(debit,expected,JSON.stringify({cap,held,requested,active}));
  assert.equal(whole,expected,JSON.stringify({cap,held,requested,active}));
  cases++;
 }
 assert.equal(cases,210);
});
