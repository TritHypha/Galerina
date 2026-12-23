import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reviewFungiApp} from "../lib/fungi-app-mutations.mjs";

// Each row must compile and produce the specified behavioral difference.
// These are synthetic logical budgets. No physical allocation is performed.
const source=new URL("../../packages/fungi/core/memory-envelope/src/request-memory.fungi",import.meta.url);
const claims=[
 ["denial-priority","complete == -1 || disjoint == -1","complete == -1 && disjoint == -1",
  "requestMemoryK3",[10,1,1,1,1,1,-1,1],-1,0],
 ["incomplete","complete != 1 || disjoint != 1","complete != 1 && disjoint != 1",
  "requestMemoryK3",[10,1,1,1,1,1,1,0],0,1],
 ["negative-evidence","if evidence == -1 { return -1 }","if evidence == -1 { return 1 }",
  "reservationMemoryK3",[10,1,1,-1],-1,1],
 ["retained-bound","if retained > ceiling","if retained >= ceiling",
  "reservationMemoryK3",[10,10,0,1],1,-1],
 ["reserved-bound","if reserved > remaining","if reserved >= remaining",
  "reservationMemoryK3",[10,4,6,1],1,-1],
 ["proof-bound","if proofs > afterSnapshots","if proofs >= afterSnapshots",
  "requestMemoryK3",[10,1,2,7,0,0,1,1],1,-1],
 ["worker-bound","if workers > afterProofs","if workers >= afterProofs",
  "requestMemoryK3",[10,1,2,3,4,0,1,1],1,-1],
 ["result-bound","if results > afterWorkers","if results >= afterWorkers",
  "requestMemoryK3",[10,1,2,3,2,2,1,1],1,-1]
];

test("whole-request memory policy detects each behavioral mutation",async()=>{
 const original=readFileSync(source);
 const receipt=await reviewFungiApp(source,claims);
 assert.equal(receipt.exit,1,JSON.stringify(receipt));
 assert.deepEqual(receipt.claims,claims.map(([id])=>id+"=detected"));
 assert.deepEqual(readFileSync(source),original);
});
