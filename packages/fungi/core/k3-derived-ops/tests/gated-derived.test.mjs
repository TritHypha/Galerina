import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../tensor-plugin/wasm/build.mjs";
import {buildGatedDerived, gatedSource} from "../wasm/gated-derived.mjs";

const bytes = readFileSync(new URL("../wasm/gated-derived.wasm", import.meta.url));
const gate = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
const trits = [-1, 0, 1];
const wire = value => value === 0 ? -128 : value;

test("versioned derived cases agree with the independent tables and Fungi", () => {
  const fixture = JSON.parse(readFileSync(new URL("../verification/derived-cases-v1.json", import.meta.url), "utf8"));
  assert.equal(fixture.schema, "galerina.derived-k3-verification.v1");
  assert.equal(fixture.rows.length, 18);
  const internal = value => value === -128 ? 0 : value;
  for (const [a, b, complete, ...expected] of fixture.rows) {
    for (const [i, [name, fn]] of [["xor", gate.k3XorRequiringEvidence],
      ["xnor", gate.k3XnorRequiringEvidence], ["implies", gate.k3ImpliesRequiringEvidence]].entries()) {
      assert.equal(wire(pair(name, internal(a), internal(b), complete)), expected[i]);
      assert.equal(wire(fn(internal(a), internal(b), complete)), expected[i]);
    }
  }
});

function pair(op, a, b, complete) {
  if (!trits.includes(a) || !trits.includes(b) || ![0, 1].includes(complete)) return 0;
  if (op === "implies") {
    if (a === 1 && b === -1) return -1;
    if (complete !== 1 || a === 0 || b === 0) return 0;
    return 1;
  }
  if (a === 0 || b === 0) return 0;
  const satisfied = op === "xor" ? a !== b : a === b;
  if (!satisfied) return -1;
  return complete === 1 ? 1 : 0;
}

test("gated operators agree with independent tables and signed wire conversion", () => {
  for (const a of [...trits, -128, 2]) for (const b of [...trits, -128, 2])
  for (const complete of [-1, 0, 1, 2]) {
    assert.equal(gate.k3XorRequiringEvidence(a, b, complete), pair("xor", a, b, complete));
    assert.equal(gate.k3XnorRequiringEvidence(a, b, complete), pair("xnor", a, b, complete));
    assert.equal(gate.k3ImpliesRequiringEvidence(a, b, complete), pair("implies", a, b, complete));
    if (trits.includes(a) && trits.includes(b) && [0, 1].includes(complete)) {
      for (const [op, fn] of [[1, gate.k3XorRequiringEvidence], [2, gate.k3XnorRequiringEvidence],
        [3, gate.k3ImpliesRequiringEvidence]]) {
        assert.equal(gate.wirePair(op, wire(a), wire(b), wire(complete)), wire(fn(a, b, complete)));
      }
    }
  }
});

test("exactly-one requires complete frames and evidence through six lanes", () => {
  let cases = 0;
  for (let size = 1; size <= 6; size++) for (let n = 0; n < 3 ** size; n++) {
    let code = n, cursor = 10, positives = 0, unknowns = 0;
    for (let index = 0; index < size; index++) {
      const value = trits[code % 3];
      code = Math.floor(code / 3);
      positives += Number(value === 1);
      unknowns += Number(value === 0);
      cursor = gate.oneStep(cursor, wire(value), index, size);
    }
    const expected = positives >= 2 ? -1 : unknowns ? 0 : positives === 1 ? 1 : -1;
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, size, size, 1), wire(expected));
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, size, size, 0), expected === -1 ? -1 : -128);
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, size, size, 2), -128);
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, size - 1, size, 1), -1);
    cases++;
  }
  assert.equal(cases, 1092);
  for (const [positiveAt, extra, expected] of [[0, -1, 1], [4095, -1, 1],
    [0, 1, -1], [4095, 0, -128]]) {
    let cursor = 10;
    for (let index = 0; index < 4096; index++) {
      const value = index === positiveAt ? 1 : index === (positiveAt === 0 ? 4095 : 0) ? extra : -1;
      cursor = gate.oneStep(cursor, wire(value), index, 4096);
    }
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, 4096, 4096, 1), expected);
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, 4096, 4096, 0), expected === -1 ? -1 : -128);
    assert.equal(gate.exactlyOneFinishRequiringEvidence(cursor, 4095, 4096, 1), -1);
  }
  assert.equal(gate.exactlyOneFinishRequiringEvidence(-1, 4097, 4097, 1), -1);
  for (const value of [-1, 0, 1, 2]) for (const complete of [-1, 0, 1, 2])
  for (const authority of [-1, 0, 1, 2]) {
    assert.equal(gate.derivedAdmissionExit(value, complete, authority),
      value === 1 && complete === 1 && authority === 1 ? 1 : -1);
  }
});

test("the new artifact reproduces and missing evidence controls detect weakened gates", async () => {
  assert.deepEqual(await buildGatedDerived(), bytes);
  const source = gatedSource();
  const guard = "if complete == 0 { return k3And(value, 0) }";
  assert.equal(source.split(guard).length, 2);
  const mutant = await compile(source.replace(guard, "if complete == 0 { return value }"), "gated-mutant.fungi");
  assert.equal(gate.k3XorRequiringEvidence(-1, 1, 0), 0);
  assert.equal(mutant.exports.k3XorRequiringEvidence(-1, 1, 0), 1);
});
