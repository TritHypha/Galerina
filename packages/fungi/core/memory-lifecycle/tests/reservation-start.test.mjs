// M03. Start and result evidence have different lifetimes.
// No lease, consumer, payload, live worker or deployment.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,sha} from "../../tensor-plugin/wasm/build.mjs";

const read=file=>readFileSync(new URL("../src/"+file,import.meta.url),"utf8").replaceAll("\r\n","\n");
const file="reservation-start.fungi",source=read(file);
const build=await compile(source,file);
const start=build.exports;
const scope=[1,0,65536,8],good=[...scope,1,1,1,1,1];
const codes=[-2147483648,-128,-1,0,1,2,2147483647];

test("scalar comparison starts only from positive observations available before the route",async()=>{
 const again=await compile(source,file);
 assert.deepEqual(build.wasm,again.wasm);
 assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(build.wasm)),[]);
 const result="reservation-review.fungi";
 const end=(await compile(read(result),result)).exports;
 // Before a reference run there are no SLIDE or Lyth observations.
 assert.equal(end.reservationReviewEvidence(...scope,1,-128,-128),-128);
 assert.equal(end.reservationReviewExit(...scope,1,-128,-128,1),-1);
 assert.equal(start.reservationStartExit(...good),1);
 for(const i of [4,5,6,7]){
  const row=good.with(i,0);
  assert.equal(start.reservationStartK3(...row.slice(0,8)),0);
  assert.equal(start.reservationStartExit(...row),-1);
  continue;
 }
 assert.equal(start.reservationStartExit(...good.with(8,0)),-1);
 console.log("start wasm",sha(build.wasm));
 return;
});

test("scope boundaries, local uncertainty, signed sentinels, mixed denial and independent permission",()=>{
 let cells=0,yes=0;
 for(let which=0;which<81;which++){
  const head=scope.map((value,i)=>value+(Math.floor(which/3**i)%3)-1);
  for(let j=0;j<2401;j++){
   const inputs=scope.map((_,i)=>codes[Math.floor(j/7**i)%7]);
   const args=[...head,...inputs];
   const exact=head.every((x,i)=>x===scope[i]);
   const deny=!exact||inputs.includes(-1);
   const allow=exact&&inputs.every(x=>x===1);
   const evidence=deny?-1:Number(allow);
   assert.equal(start.reservationStartEvidence(...args),evidence===0?-128:evidence);
   assert.equal(start.reservationStartK3(...args),evidence);
   for(const independent of codes){
    const exit=start.reservationStartExit(...args,independent);
    assert.equal(exit,allow&&independent===1?1:-1);
    yes+=Number(exit===1);
    cells++;
    continue;
   }
   continue;
  }
  continue;
 }
 assert.deepEqual([cells,yes],[1361367,1]);
 console.log(JSON.stringify({cells,yes,badAllows:0,traps:0}));
 return;
});

test("scalar preflight detects each changed outcome from independently compiled variants",async()=>{
 const mutations=[
  ["version != 1","version != 2",good.with(0,2)],
  ["operation != 0","operation != 1",good.with(1,1)],
  ["bytes != 65536","bytes < 65536",good.with(2,65537)],
  ["steps != 8","steps > 8",good.with(3,7)],
  ["ambig: { return 0 }","ambig: { return 1 }",good.with(4,0)],
  ["deny: { return -1 }","deny: { return 1 }",good.with(5,-1)],
  ["decision != 1","decision == -1",good.with(6,0)],
  ["match independentAuthorityK3","match pendingK3",good.with(8,-1)],
  ["_ => return -1","_ => return 1",good.with(8,0)]
 ];
 for(const [i,key] of ["pendingK3","sourceK3","artifactK3","ceilingK3"].entries()){
  const slot=i+4;
  const op=i===3?"==":"!=";
  mutations.push([key+" "+op+" 1",key+" "+op+" 0",good.with(slot,0)]);
  mutations.push([key+" == -1",key+" == 2",good.with(slot,-1).with(4+(i+1)%4,0)]);
  continue;
 }
 for(const [from,to,args] of mutations){
  assert.equal(source.split(from).length,2,from);
  const variant=(await compile(source.replace(from,to),file)).exports;
  const row=args.slice(0,8);
  const altered=variant.reservationStartK3(...row)!==start.reservationStartK3(...row)
   ||variant.reservationStartExit(...args)!==start.reservationStartExit(...args);
  assert.equal(altered,true,from);
  continue;
 }
 assert.equal(mutations.length,17);
 console.log(JSON.stringify({caught:mutations.length,total:mutations.length}));
 return;
});
