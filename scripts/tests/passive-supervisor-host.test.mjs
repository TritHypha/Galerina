// Run with --experimental-test-module-mocks. No physical device is opened.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { readFileSync } from 'node:fs';

let verdict = 1, age = 0, load = 0, closes = 0;
mock.module(new URL('../../packages/fungi/core/generic-hardware-evidence/host/supervisor-provider.mjs', import.meta.url), {
  namedExports: { createSupervisorProvider: (startService, kind) => {
    assert.equal(typeof startService, 'function');
    assert.ok(kind === 'cpu' || kind === 'gpu');
    return {
      async read() { return { ok: true, verdict, at: performance.now() - age, cpu: { utilPct: load } }; },
      async close() { closes++; },
    };
  } },
});
// A permissive legacy provider must never admit execution through the supervisor.
mock.module(new URL('../../packages/fungi/core/hardware-sensor-plugin/index.mjs', import.meta.url), {
  namedExports: { sensors: () => { throw Error('legacy sensor provider must not be used by the supervisor'); } },
});
const { runPassiveSlice, runPassiveSession, closePassiveSupervisor, passiveStatus } = await import(
  '../../packages/fungi/core/compute-pacing/passive-supervisor.mjs');
const { passiveNativeSession } = await import(
  '../../packages/fungi/core/compute-pacing/passive-native-session.mjs');
const { runPassiveWorker } = await import(
  '../../packages/fungi/core/compute-pacing/passive-worker.mjs');
const { runPassiveWasmInvoke } = await import(
  '../../packages/fungi/core/compute-pacing/passive-wasm-invoke.mjs');
const { runPassiveGovernedFlow } = await import(
  '../../packages/fungi/core/compute-pacing/passive-governed-run.mjs');
const compilerUrl = new URL('../../packages-ts/galerina-core-compiler/dist/index.js', import.meta.url).href;
const compiler = await import(compilerUrl);
const wasmFixture = await compiler.assembleWAT('(module (func (export "answer") (result i32) (i32.const 42)))');
assert.equal(wasmFixture.valid, true);
assert.deepEqual(wasmFixture.diagnostics, []);
const workerFixture = new URL('./support/passive-worker-fixture.mjs', import.meta.url);

test('host withholds stale and refused evidence and rechecks completion', async () => {
  assert.equal(await runPassiveSlice('cpu', () => 42), 42);
  let called = false;
  verdict = 0;
  await assert.rejects(runPassiveSlice('cpu', () => { called = true; }), /withheld/);
  age = 1001; verdict = 1;
  await assert.rejects(runPassiveSlice('cpu', () => { called = true; }), /withheld/);
  assert.equal(called, false);
  assert.equal(passiveStatus().health, 'UNKNOWN');
  age = 0;
  load = -128;
  await assert.rejects(runPassiveSlice('cpu', () => { called = true; }), /withheld/);
  load = 100;
  await assert.rejects(runPassiveSlice('cpu', () => { called = true; }), /withheld/);
  load = 0;
  await assert.rejects(runPassiveSlice('cpu', () => { verdict = -1; return 1; }), /withheld/);
  verdict = 1;
  await assert.rejects(runPassiveSlice('unknown', () => 1), /unavailable|unknown/);
});

test('a refused completion observation withholds a completed slice', async () => {
  await assert.rejects(runPassiveSlice('cpu', () => {
    verdict = -1;
    return 23;
  }), /completion withheld/);
  verdict = 1;
});

test('renewable passive sessions continue beyond one lease while evidence stays fresh', async () => {
  const result = await runPassiveSession('cpu', () => new Promise(resolve => setTimeout(() => resolve(23), 850)));
  assert.equal(result, 23);
  assert.equal(passiveStatus().activeCpu, 0);
});

test('aggregate supervisor reservations cap concurrent CPU workers and retain capacity until settlement', async () => {
  const limit = Math.floor(availableParallelism() / 2);
  assert.ok(limit >= 1);
  const entered = [], release = [];
  const tasks = Array.from({ length: limit }, () => {
    let markEntered;
    entered.push(new Promise(resolve => { markEntered = resolve; }));
    return runPassiveSession('cpu', () => new Promise(resolve => {
      release.push(resolve);
      markEntered();
    }));
  });
  await Promise.all(entered);
  assert.equal(passiveStatus().activeCpu, limit);
  let overflowStarted = false;
  await assert.rejects(runPassiveSession('cpu', () => { overflowStarted = true; }), /withheld/);
  assert.equal(overflowStarted, false);
  for (const finish of release) finish('done');
  const results = await Promise.all(tasks);
  assert.ok(results.every(result => result === 'done'));
  assert.equal(passiveStatus().activeCpu, 0);
});

test('renewable passive sessions do not start without initial ALLOW evidence', async () => {
  let started = false;
  verdict = 0;
  await assert.rejects(runPassiveSession('cpu', () => { started = true; }), /withheld/);
  assert.equal(started, false);
  assert.equal(passiveStatus().activeCpu, 0);
  verdict = 1;
});

test('renewable passive sessions cancel on refusal and wait for operation cleanup', async () => {
  let enteredResolve, abortedResolve, cleaned = false;
  const entered = new Promise(resolve => { enteredResolve = resolve; });
  const aborted = new Promise(resolve => { abortedResolve = resolve; });
  const task = runPassiveSession('cpu', signal => new Promise(resolve => {
    enteredResolve();
    signal.addEventListener('abort', () => {
      abortedResolve();
      setTimeout(() => { cleaned = true; resolve(); }, 15);
    }, { once: true });
  }));
  await entered;
  verdict = 0;
  await aborted;
  await assert.rejects(task, /cancelled|withheld/);
  assert.equal(cleaned, true);
  assert.equal(passiveStatus().activeCpu, 0);
  verdict = 1;
});

test('renewable passive sessions cancel when a lease cannot renew from fresh telemetry', async () => {
  let enteredResolve, abortedResolve;
  const entered = new Promise(resolve => { enteredResolve = resolve; });
  const aborted = new Promise(resolve => { abortedResolve = resolve; });
  const task = runPassiveSession('cpu', signal => new Promise(resolve => {
    enteredResolve();
    signal.addEventListener('abort', () => { abortedResolve(); resolve(); }, { once: true });
  }));
  await entered;
  age = 1001;
  await aborted;
  await assert.rejects(task, /cancelled|withheld/);
  assert.equal(passiveStatus().activeCpu, 0);
  age = 0;
});

test('native sessions defer startup and wipe withheld output', async () => {
  let opens = 0, closes = 0;
  const denied = passiveNativeSession(() => { opens++; throw Error('unexpected'); });
  verdict = 0;
  await assert.rejects(denied.call(Buffer.alloc(1), 1), /withheld/);
  assert.equal(opens, 0);
  verdict = 1;
  const bytes = Buffer.from([7]);
  const session = passiveNativeSession(() => ({
    async call() { verdict = -1; return { data: bytes }; },
    async close() { closes++; },
  }));
  await assert.rejects(session.call(Buffer.alloc(1), 1), /withheld/);
  assert.equal(bytes[0], 0);
  assert.equal(closes, 1);
  verdict = 1;
});

test('native cancellation waits for worker shutdown', async () => {
  let rejectCall, stopped = false;
  const session = passiveNativeSession(() => ({
    call() { verdict = -1; return new Promise((_, reject) => { rejectCall = reject; }); },
    async close() { rejectCall?.(Error('cancelled')); await new Promise(r => setTimeout(r, 5)); stopped = true; },
  }));
  await assert.rejects(session.call(Buffer.alloc(1), 1));
  assert.equal(stopped, true);
  assert.equal(passiveStatus().activeCpu, 0);
  verdict = 1;
});

test('host-owned worker results require exit and unsafe work is terminated', async () => {
  assert.equal(await runPassiveWorker('cpu', workerFixture, { value: 17 }), 17);
  const started = performance.now();
  assert.equal(await runPassiveWorker('cpu', workerFixture, { value: 19, waitMs: 180 }), 19);
  assert.ok(performance.now() - started >= 150, 'session should renew beyond one 100 ms lease');
  const task = runPassiveWorker('cpu', workerFixture, { wait: true });
  const change = setTimeout(() => { verdict = -1; }, 15);
  try { await assert.rejects(task, /cancelled|exceeded|withheld/); }
  finally { clearTimeout(change); verdict = 1; }
  assert.equal(passiveStatus().activeCpu, 0);
});

test('raw pure WASM invocation runs in a passively admitted terminable worker', async () => {
  const input = { wasm: wasmFixture.wasm, flowName: 'answer', args: [], seedStrings: [], declaredReturn: 'Int' };
  const result = await runPassiveWasmInvoke(input);
  assert.equal(result.ok, true);
  assert.equal(result.raw, 42);
  assert.equal(result.display, 42);
  const wrongArity = await runPassiveWasmInvoke({ ...input, args: [7] });
  assert.deepEqual({ ok: wrongArity.ok, kind: wrongArity.kind, expected: wrongArity.expected },
    { ok: false, kind: 'arity', expected: 0 });
  const missing = await runPassiveWasmInvoke({ ...input, flowName: 'missing' });
  assert.equal(missing.ok, false);
  assert.equal(missing.kind, 'missing');
  const stringModule = await compiler.assembleWAT(
    '(module (import "host" "__int_to_str" (func $i2s (param i32) (result i32))) (func (export "answer") (result i32) (call $i2s (i32.const 42))))');
  assert.equal(stringModule.valid, true);
  const stringResult = await runPassiveWasmInvoke({ ...input, wasm: stringModule.wasm, declaredReturn: 'String' });
  assert.equal(stringResult.ok, true);
  assert.equal(stringResult.display, '"42"');
  verdict = 0;
  await assert.rejects(runPassiveWasmInvoke(input), /withheld/);
  verdict = 1;
});

test('governed interpreter execution runs in a passively admitted worker with matching result evidence', async () => {
  const source = `secure flow permitted(request: String) -> Result<String, ApiError>
contract { intent { "passive worker parity" } } {
  return Ok("ok")
}`;
  const args = new Map([['request', { __tag: 'string', value: 'accepted' }]]);
  const expected = await compiler.run(source, 'governed-passive.fungi', 'permitted', args, { mode: 'dev' });
  const actual = await runPassiveGovernedFlow({ source, file: 'governed-passive.fungi', flowName: 'permitted', args });
  assert.equal(actual.ok, expected.ok);
  assert.deepEqual(actual.value, expected.value);
  assert.deepEqual(actual.diagnostics, expected.diagnostics.map(item => ({
    code: String(item.code ?? ''), severity: String(item.severity ?? ''), message: String(item.message ?? ''),
  })));
  assert.deepEqual(actual.governanceDiagnostics, expected.governanceDiagnostics.map(item => ({
    code: String(item.code ?? ''), severity: String(item.severity ?? ''), message: String(item.message ?? ''),
  })));
  assert.deepEqual(actual.execution.effectsObserved, expected.execution.audit.effectsObserved);
  assert.equal(passiveStatus().activeCpu, 0);
});

test('GPU passive sessions use the 20 ms dispatch cap and stay admitted when healthy', async () => {
  verdict = 1; age = 0; load = 0;
  assert.equal(await runPassiveSession('gpu', () => 42), 42);
  assert.equal(passiveStatus().activeGpu, 0);
  const source = readFileSync(new URL('../../packages/fungi/core/compute-pacing/passive-supervisor.mjs', import.meta.url), 'utf8');
  assert.match(source, /workSliceMs = gpu \? 20 : 100/);
  const bytes = readFileSync(new URL('../../packages/fungi/core/compute-pacing/passive_dispatch_budget.wasm', import.meta.url));
  const budget = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.admitPassiveDispatchBudgetK3;
  const threads = availableParallelism();
  assert.equal(budget(1, 0, threads, 0, 0, 1, 0, 1, 20), 1);
  assert.equal(budget(1, 0, threads, 0, 0, 1, 0, 1, 21), -1);
  assert.equal(budget(1, 0, threads, 0, 0, 1, 0, 1, 100), -1);
  assert.equal(await runPassiveSession('cpu', () => 7), 7);
});

test('host keeps a GPU reservation until the operation settles', async () => {
  let started, release;
  const entered = new Promise(resolve => { started = resolve; });
  const held = runPassiveSlice('gpu', () => new Promise(resolve => { release = resolve; started(); }));
  await entered;
  await assert.rejects(runPassiveSlice('gpu', () => 1), /withheld/);
  release(7);
  assert.equal(await held, 7);
  await closePassiveSupervisor();
  assert.equal(closes, 2); // CPU and GPU providers close independently.
  assert.equal(passiveStatus().health, 'CLOSED');
  assert.ok(passiveStatus().transitions.length <= 64);
  await assert.rejects(runPassiveSlice('cpu', () => 1), /unavailable/);
});
