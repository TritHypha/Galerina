import assert from "node:assert/strict";
import { it } from "node:test";

// Test support only. A trap, a missing export or a compilation error must fail
// the test. Only a real change from the expected K3 result counts as detection.
function observe(mutant, subject) {
  const outputs = [];
  mutant.probe(subject, (actual, expected) => {
    assert.ok([-1, 0, 1].includes(actual), mutant.name);
    assert.ok([-1, 0, 1].includes(expected), mutant.name);
    return outputs.push({ actual, expected });
  });
  assert.ok(outputs.length > 0, mutant.name);
  return outputs;
}

function compare(mutant, reference, candidate, changed) {
  const baseline = observe(mutant, reference);
  const altered = observe(mutant, candidate);
  assert.equal(altered.length, baseline.length, mutant.name);
  for (const [index, { actual, expected }] of baseline.entries()) {
    assert.equal(actual, expected, mutant.name);
    assert.equal(altered[index].expected, expected, mutant.name);
    assert.equal(altered[index].actual !== expected, changed,
      changed ? `MUTANT ESCAPED: ${mutant.name}` : `UNCHANGED MODULE DIFFERS: ${mutant.name}`);
  }
  return;
}

export function verifyK3Mutants(mutants, count, source, reference, compile) {
  assert.equal(mutants.length, count);
  assert.ok(count > 0 && count <= 64);
  it("rejects unchanged modules as evidence of detection", async () => {
    const unchanged = await compile(source);
    for (const mutant of mutants) compare(mutant, reference, unchanged, false);
    return;
  });

  for (const mutant of mutants) {
    it(`catches ${mutant.name}`, async () => {
      assert.equal(source.split(mutant.find).length - 1, 1, `anchor count for ${mutant.name}`);
      const edited = source.replace(mutant.find, () => mutant.replace);
      assert.notEqual(edited, source, `edit missed for ${mutant.name}`);
      const candidate = await compile(edited);
      return compare(mutant, reference, candidate, true);
    });
  }
  return;
}
