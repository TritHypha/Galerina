import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../../core/tensor-plugin/wasm/build.mjs';

test('golden 004 executes each typed Verdict arm in WebAssembly', async () => {
  const source = readFileSync(new URL('../../../../../docs/examples/golden/004-k3-check.fungi', import.meta.url), 'utf8');
  const built = await compile(source, '004-k3-check.fungi');
  const instance = new WebAssembly.Instance(new WebAssembly.Module(built.wasm));
  const evaluate = instance.exports.durabilityEvidence;
  // Typed Verdict uses the emitted ABI's signed wire values. Bool uses 0 and 1.
  for (const shape of [0, 1]) {
    for (const released of [0, 1]) {
      assert.equal(evaluate(-1, shape, released), -1);
      assert.equal(evaluate(-128, shape, released), 0);
      assert.equal(evaluate(1, shape, released), shape === 1 && released === 0 ? 0 : -1);
    }
  }
  for (const invalid of [0, 2, -2, 127]) {
    assert.throws(() => evaluate(invalid, 1, 0), WebAssembly.RuntimeError);
  }
});
