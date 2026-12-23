import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as compiler from '../../../../../packages-ts/galerina-core-compiler/dist/index.js';
import {strictExitPolicy, inspectExits, inspectLowering} from '../../../../../galerina.mjs';

const policy = await strictExitPolicy(compiler);
assert.equal(policy.ok, true);

test('fuel progress accepts only the supported bounded counter', () => {
  const progress = policy.rules.exitFuelProgress;
  assert.equal(progress(0, 1, 100000), 1);
  assert.equal(progress(0, 1, 1), 1);
  for (const args of [[1, 1, 10], [0, 0, 10], [0, 2, 10], [0, 1, 0], [0, 1, 100001]]) {
    assert.equal(progress(...args), -1);
  }
});

test('lowered loop requires the declared zero-initialised fuel local and bounded increment', () => {
  const source = readFileSync(new URL('../../../../../docs/examples/golden/008-while-bool-guard.fungi', import.meta.url), 'utf8');
  const parsed = compiler.parseProgram(source, '008.fungi', {requireVersionHeader:true});
  assert.deepEqual(parsed.diagnostics, []);
  assert.deepEqual(inspectExits(parsed.ast, compiler.lex(source, '008.fungi').tokens, policy.rules), []);
  const fx = compiler.checkEffects(parsed.flows, parsed.ast, 'production', true);
  const {gir} = compiler.emitGIR(parsed.ast, parsed.flows, fx);
  const rows = compiler.buildWATModuleFromGIR(gir, undefined, 'wasm-standalone', parsed.ast, true).functions;
  const strings = compiler.getInternedStrings();
  const layouts = compiler.buildWATRecordLayouts(parsed.ast);
  const check = input => inspectLowering(parsed.ast, input, policy.rules, strings, layouts);
  assert.deepEqual(check(rows), {issues:[], withheld:[]});
  for (const [before, after] of [
    ['(local $__while_fuel_0 i32)', ''],
    ['(i32.add (local.get $__while_fuel_0) (i32.const 1))', '(i32.add (local.get $__while_fuel_0) (i32.const 0))'],
    ['(i32.const 100000)', '(i32.const 100001)'],
  ]) {
    assert.ok(rows[0].body.includes(before));
    const changed = [{...rows[0], body:rows[0].body.replace(before, after)}];
    assert.ok(check(changed).issues.some(issue => issue.code === 'FUNGI-EXIT-LOOP'));
  }
});
