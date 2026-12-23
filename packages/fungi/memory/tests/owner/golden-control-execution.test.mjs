import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compile} from '../../../core/tensor-plugin/wasm/build.mjs';

async function exportedGolden(file, name) {
  const source = readFileSync(new URL(`../../../../../docs/examples/golden/${file}`, import.meta.url), 'utf8');
  const built = await compile(source, file);
  const instance = new WebAssembly.Instance(new WebAssembly.Module(built.wasm));
  return instance.exports[name];
}

test('golden Boolean guard executes both explicit exits', async () => {
  const evaluate = await exportedGolden('001-bool-if.fungi', 'boolToInt');
  assert.equal(evaluate(0), 333);
  assert.equal(evaluate(1), 777);
});

test('golden bounded loop exits on zero, negative and positive limits', async () => {
  const countTo = await exportedGolden('008-while-bool-guard.fungi', 'countTo');
  for (const limit of [-2, 0, 1, 5, 32]) {
    assert.equal(countTo(limit), Math.max(0, limit));
  }
});

test('golden Result match preserves both values and the named fallback', () => {
  const root = fileURLToPath(new URL('../../../../../', import.meta.url));
  for (const [mode, expected] of [[1, '{"__tag":"int","value":10}'],
    [2, '{"__tag":"int","value":20}'], [9, 'Err("MODE")']]) {
    const result = spawnSync(process.execPath, ['galerina.mjs', 'run',
      'docs/examples/golden/003-result-match.fungi', '--invoke', 'selectModeResult',
      String(mode), '--governed'], {cwd: root, encoding: 'utf8', timeout: 15000});
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.split(/\r?\n/u)[0], expected);
    assert.match(result.stdout, /governed.*effects=\[\]/u);
  }
});
