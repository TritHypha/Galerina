import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiler from '../../../../../packages-ts/galerina-core-compiler/dist/index.js';
import {strictExitPolicy, inspectExits} from '../../../../../galerina.mjs';

const policy = await strictExitPolicy(compiler);
assert.equal(policy.ok, true);

function chain(count) {
  const flows = [];
  for (let i = 0; i < count; i += 1) {
    const value = i + 1 === count ? 'x' : 'step' + (i + 1) + '(x)';
    flows.push('pure flow step' + i + '(x: Int) -> Int\n' +
      'contract { intent { "Local call depth fixture." } effects {} }\n' +
      '{ return ' + value + ' }');
  }
  return '@version 1\n' + flows.join('\n');
}

function inspect(source) {
  const parsed = compiler.parseProgram(source, 'depth.fungi', {requireVersionHeader:true});
  assert.deepEqual(parsed.diagnostics, []);
  return inspectExits(parsed.ast, compiler.lex(source, 'depth.fungi').tokens, policy.rules);
}

test('local call depth uses the inclusive strict frame bound', () => {
  assert.equal(policy.rules.exitCallDepth(0), -1);
  assert.equal(policy.rules.exitCallDepth(256), 1);
  assert.equal(policy.rules.exitCallDepth(257), -1);
  assert.deepEqual(inspect(chain(256)), []);
  const issues = inspect(chain(257));
  assert.ok(issues.some(issue => issue.code === 'FUNGI-EXIT-CALL-DEPTH' && issue.exit === -1));
});

test('a cycle remains unproved even when its apparent depth is small', () => {
  const source = chain(2).replace('{ return x }', '{ return step0(x) }');
  assert.ok(inspect(source).some(issue => issue.code === 'FUNGI-EXIT-RECURSION'));
});

test('repeated calls count separately even when the call graph has one edge', () => {
  const doubled = count => chain(count).replace(/return (step\d+\(x\))/g, 'return $1 + $1');
  assert.deepEqual(inspect(doubled(12)), []);
  assert.deepEqual(inspect(doubled(30)), []);
  assert.equal(policy.rules.exitWorkBudget(8192), 1);
  assert.equal(policy.rules.exitWorkBudget(8193), -1);
  assert.equal(policy.rules.exitWorkBudget(0), -1);
});

test('nested loops and calls inside loops contribute to the visit bound', () => {
  const loop = nested => '@version 1\n' +
    'pure flow count(x: Int) -> Int { mut n: Int = 0\n' +
    'while n < x { ' + (nested ? 'while n < x { n = n + 1 }' : 'n = n + 1') +
    ' }\nreturn n }';
  assert.deepEqual(inspect(loop(false)), []);
  assert.deepEqual(inspect(loop(true)), []);
  const calls = chain(12).replace(/return (step\d+\(x\))/g, 'return $1 + $1');
  const inLoop = calls + '\npure flow run(x: Int) -> Int { mut n: Int = 0\n' +
    'while n < x { n = step0(n) }\nreturn n }';
  assert.deepEqual(inspect(inLoop), []);
});

test('unrepresentable source-work bounds refuse without numeric overflow', () => {
  const flows = [];
  for (let i = 0; i < 250; i += 1) {
    const next = i === 249 ? 'x' : 'step' + (i + 1) + '(x)';
    flows.push('pure flow step' + i + '(x: Int) -> Int ' +
      '{ while x < 1 { while x < 1 { return ' + next + ' } } return x }');
  }
  assert.ok(inspect('@version 1\n' + flows.join('\n')).some(
    issue => issue.code === 'FUNGI-EXIT-WORK' && issue.exit === -1));
});
