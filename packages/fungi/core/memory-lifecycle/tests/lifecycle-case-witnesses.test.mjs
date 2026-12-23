import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Local predicate witnesses. These inputs are observations, not authority.
const bytes = readFileSync(new URL("../wasm/memory_lifecycle.wasm", import.meta.url));
const gates = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
// Each row contains an accepted, refused and unknown witness where supported.
// M20 represents completeness alone and has no separate DENY input.
const cases = [
  ["M01Cleanup", [1,1], [0,1], [1,0]],
  ["M02Ownership", [1,1], [2,1], [1,0]],
  ["M03Generation", [1,1], [2147483646,1], [1,0]],
  ["M04WipeOrder", [1,2,1], [2,2,1], [1,2,0]],
  ["M05Custody", [1,4,4,1], [0,4,4,1], [1,4,4,0]],
  ["M06Stale", [2,2,1], [1,2,1], [2,2,0]],
  ["M07Stuck", [0,1], [1,1], [0,0]],
  ["M08Retention", [4,1,4,1,1], [5,1,4,1,1], [4,1,4,1,0]],
  ["M09Lease", [0,1], [1,1], [0,0]],
  ["M10Expiry", [1,2,1], [2,2,1], [1,2,0]],
  ["M11Cancel", [0,0], [1,0], [2,0]],
  ["M12Restart", [1], [-1], [0]],
  ["M13Reset", [0,1], [1,1], [0,0]],
  ["M14Erase", [1,1], [0,1], [1,0]],
  ["M15Alias", [0,1], [1,1], [0,0]],
  ["M16Epoch", [2,2,1], [1,2,1], [2,2,0]],
  ["M17Allocation", [2,2,1], [1,2,1], [2,2,0]],
  ["M18Consumed", [1,1,1], [2,1,1], [1,1,0]],
  ["M19Quarantine", [1,1,1], [2,1,1], [1,1,0]],
  ["M20Complete", [1], [], [0]],
];

for (const [name, allow, deny, unknown] of cases) {
  test("local lifecycle witness " + name, () => {
    const gate = gates["k3Life" + name];
    assert.equal(typeof gate, "function");
    assert.equal(gate(...allow), 1);
    if (deny.length > 0) assert.equal(gate(...deny), -1);
    assert.equal(gate(...unknown), 0);
  });
}
