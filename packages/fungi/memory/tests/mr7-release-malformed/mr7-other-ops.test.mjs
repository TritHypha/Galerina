// All malformed replies quarantine. Disposal remains terminal.
import { test } from "node:test";
import { stateAfter, expectPacked, ST, KEEP_OPS, MALFORMED, UNLISTED } from "./mr7-harness.mjs";

for (const op of KEEP_OPS) {
  test("op " + op + " unlisted (111) quarantines", () => {
    expectPacked(stateAfter(op, ST.active, UNLISTED), ST.quarantined, "op " + op + " 111");
  });
}

test("op 3 use malformed (110) quarantines", () => {
  expectPacked(stateAfter(3, ST.active, MALFORMED), ST.quarantined, "op 3 110");
});

test("op 5 dispose of a 110 reply is still Disposed", () => {
  expectPacked(stateAfter(5, ST.active, MALFORMED), ST.disposed, "op 5 110");
});

test("op 9 is still the first unlisted op", () => {
  expectPacked(stateAfter(9, ST.active, UNLISTED), 11, "op 9 111");
});
