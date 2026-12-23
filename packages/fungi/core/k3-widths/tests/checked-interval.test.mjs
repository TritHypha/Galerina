import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from '../../tensor-plugin/wasm/build.mjs';

const source = readFileSync(new URL('../src/checked-interval.fungi', import.meta.url), 'utf8');
const compiled = await compile(source, 'checked-interval.fungi');
const flows = compiled.exports;
const widths = [8, 16, 32, 64];
const points = [-2147483648, -32769, -32768, -129, -128, -1, 0, 1, 127, 128, 32767, 32768, 2147483647];

function widthResult(width, low, high) {
  if (low > high) return -1;
  if (![8, 16, 32].includes(width)) return 0;
  const fits = n => BigInt.asIntN(width, BigInt(n)) === BigInt(n);
  return fits(low) && fits(high) ? 1 : -1;
}

test('interval endpoints match an independent signed integer reference', () => {
  for (const width of widths) for (const low of points) for (const high of points) {
    assert.equal(flows.intervalWidth(width, low, high), widthResult(width, low, high));
  }
});

test('containment and overlap preserve invalid and unknown widths', () => {
  const ranges = [[-128, 127], [-32768, 32767], [-1, 1], [0, 0], [1, 0], [128, 200]];
  for (const a of widths) for (const b of widths) {
    for (const [lo, hi] of ranges) for (const [targetLo, targetHi] of ranges) {
      const x = widthResult(a, lo, hi), y = widthResult(b, targetLo, targetHi);
      const combined = x === -1 || y === -1 ? -1 : x === 1 && y === 1 ? 1 : 0;
      const contained = lo < targetLo || hi > targetHi ? -1 : combined;
      const overlap = hi < targetLo || targetHi < lo ? -1 : combined;
      assert.equal(flows.intervalContained(a, lo, hi, b, targetLo, targetHi), contained);
      assert.equal(flows.intervalOverlap(a, lo, hi, b, targetLo, targetHi), overlap);
    }
  }
});

test('standalone interval compilation is repeatable and import free', async () => {
  const again = await compile(source, 'checked-interval.fungi');
  assert.deepEqual(compiled.wasm, again.wasm);
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(compiled.wasm)), []);
});
