import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../packages/fungi/core/', import.meta.url));
// Direct process creation in core is confined to these reviewed adapters.
// Sensor observation is the control plane and cannot require its own verdict.
const adapters = new Map([
  ['compute-pacing/passive-worker.mjs', ["runPassiveSession(kind", 'new Worker(']],
  ['hardware-sensor-plugin/index.mjs', ['function openProbe', 'worker']],
  ['generic-hardware-evidence/host/hwinfo-windows.mjs', ['function createWindowsHwinfoReader', 'SCRIPT_SHA256']],
  ['crypto-plugin/pipe.mjs', ['passiveNativeSession(openNative)']],
  ['compression-io-plugin/pipe.mjs', ['passiveNativeSession(openNative)']],
  ['vector-search-plugin/pipe.mjs', ['passiveNativeSession(openNative)']],
  ['tensor-plugin/gpu.mjs', ["runPassiveSlice('gpu'", 'spawn(checkedWorker()']],
  ['tensor-plugin/matrix.mjs', ["runPassiveSlice('gpu'", 'new Channel()']],
]);

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return ['tests', 'bench', 'wasm', 'native'].includes(entry.name) ? [] : sources(path);
    }
    return entry.isFile() && entry.name.endsWith('.mjs') ? [path] : [];
  });
}

test('core process adapters remain accounted for by the passive policy audit', () => {
  const seen = new Set();
  for (const path of sources(root)) {
    const source = readFileSync(path, 'utf8');
    if (!/\b(?:node:)?child_process\b|\bnew\s+Worker\s*\(/.test(source)) continue;
    const name = relative(root, path).replaceAll('\\', '/');
    const markers = adapters.get(name);
    assert.ok(markers, `Unreviewed process adapter ${name}`);
    for (const marker of markers) assert.ok(source.includes(marker), `${name} missing ${marker}`);
    seen.add(name);
  }
  assert.deepEqual([...seen].sort(), [...adapters.keys()].sort());
});

test('passive sensor polling cadence is pinned to Fungi K3 policy', () => {
  const source = readFileSync(join(root, 'compute-pacing/passive-supervisor.mjs'), 'utf8');
  assert.match(source, /const sessionPollMs = 250, sessionLeaseMs = 750/);
  assert.match(source, /policy\.validatePassiveSessionCadenceK3\(sessionPollMs, sessionLeaseMs\)/);
  assert.match(source, /\}, sessionPollMs\)/);
  assert.doesNotMatch(source, /\}, 10\)/);
});

test('compression CPU transforms and hashes remain inside the passive slice gate', () => {
  const path = join(root, 'compression-io-plugin/index.mjs');
  const source = readFileSync(path, 'utf8');
  assert.match(source, /import\s*\{\s*runPassiveSlice\s*\}\s*from/);
  assert.match(source, /async function cpu\(operation\).*?runPassiveSlice\('cpu'/s);
  for (const expression of [
    /cpu\(\(\)\s*=>\s*hash\(input\)\)/,
    /cpu\(\(\)\s*=>\s*hash\(result\)/,
    /cpu\(\(\)\s*=>\s*record\(codec,src,data\)\)/,
    /cpu\(\(\)\s*=>\s*parse\(codec,src\)\)/,
    /cpu\(\(\)\s*=>\s*sha\.update\(/,
    /cpu\(\(\)\s*=>\s*sha\.digest\(/,
  ]) assert.match(source, expression, `missing passive CPU gate for ${expression}`);
});

test('reviewed compute entry points admit CPU, GPU and native work through the core supervisor', () => {
  const paths = new Map([
    ['compute-pacing/passive-native-session.mjs', ["runPassiveSlice('cpu'", 'worker ??= openWorker()']],
    ['tensor-plugin/passive-reference.mjs', ["runPassiveSlice('cpu'", 'return reference(part)']],
    ['tensor-plugin/gpu.mjs', ["runPassiveSlice('gpu'", 'referencePassive(job)', "runPassiveSlice('cpu'"]],
    ['tensor-plugin/matrix.mjs', ["runPassiveSlice('gpu'", "runPassiveSlice('cpu'", 'acquire()']],
    ['crypto-plugin/index.mjs', ["runPassiveSlice('cpu'", 'expected=reference(op,msg,key,iv,tag)']],
    ['vector-search-plugin/index.mjs', ["runPassiveSlice('cpu'", 'scalar({...job', 'steps.next()', 'session.run(']],
  ]);
  for (const [name, markers] of paths) {
    const source = readFileSync(join(root, name), 'utf8');
    for (const marker of markers) assert.ok(source.includes(marker), `${name} missing reviewed gate ${marker}`);
  }
});

test('large tensor and vector snapshots are prepared only inside a CPU slice', () => {
  const tensor = readFileSync(join(root, 'tensor-plugin/gpu.mjs'), 'utf8');
  assert.match(tensor, /runPassiveSlice\('cpu',\s*signal\s*=>\s*\{[\s\S]*?return snapshotJob\(input\);/);
  const matrix = readFileSync(join(root, 'tensor-plugin/matrix.mjs'), 'utf8');
  assert.match(matrix, /runPassiveSlice\('cpu',signal=>\s*\{[\s\S]*?return batchSnapshot\(inputs,options\);/);
  const vector = readFileSync(join(root, 'vector-search-plugin/index.mjs'), 'utf8');
  assert.match(vector, /runPassiveSlice\('cpu',signal=>\s*\{[\s\S]*?const q=copy\(query,T,dim\),r=copy\(rows,T,dim\*count\)/);
});

test('raw WASM CLI invocation uses the renewable passive worker boundary', () => {
  const entrypoint = readFileSync(new URL('../../galerina.mjs', import.meta.url), 'utf8');
  assert.match(entrypoint, /runPassiveWasmInvoke/);
  assert.doesNotMatch(entrypoint, /const\s+rawOutput\s*=\s*fn\(\.\.\.args\)/);
  const adapter = readFileSync(join(root, 'compute-pacing/passive-wasm-invoke.mjs'), 'utf8');
  assert.match(adapter, /runPassiveWorker\('cpu'/);
  const worker = readFileSync(join(root, 'compute-pacing/passive-wasm-runner.mjs'), 'utf8');
  assert.match(worker, /WebAssembly\.instantiate\(workerData\.wasm,\s*host\.imports\)/);
  assert.match(worker, /fn\(\.\.\.workerData\.args\)/);
});

test('governed CLI invocation uses the renewable passive worker boundary', () => {
  const entrypoint = readFileSync(new URL('../../galerina.mjs', import.meta.url), 'utf8');
  assert.match(entrypoint, /runPassiveGovernedFlow/);
  assert.doesNotMatch(entrypoint, /await\s+m\.run\(source,\s*fungiFile,\s*gflow,\s*gargs/);
  const adapter = readFileSync(join(root, 'compute-pacing/passive-governed-run.mjs'), 'utf8');
  assert.match(adapter, /runPassiveWorker\('cpu'/);
  const worker = readFileSync(join(root, 'compute-pacing/passive-governed-runner.mjs'), 'utf8');
  assert.match(worker, /await compiler\.runCore\(/);
  assert.match(worker, /mode:\s*'dev'/);
});

test('package-root compiler run and serve routes use the core passive boundary', () => {
  const runtime = readFileSync(new URL('../../packages-ts/galerina-core-compiler/src/runtime.ts', import.meta.url), 'utf8');
  assert.match(runtime, /export async function runCore\(/);
  assert.match(runtime, /export async function serveCore\(/);
  const publicRuntime = readFileSync(new URL('../../packages-ts/galerina-core-compiler/src/runtime-entry.ts', import.meta.url), 'utf8');
  assert.match(publicRuntime, /runPassiveRuntime\(/);
  assert.match(publicRuntime, /return serveCore\(source, file, serverConfig, options, run\)/);
  assert.match(publicRuntime, /caller-supplied crypto callbacks are not admitted/);
  const index = readFileSync(new URL('../../packages-ts/galerina-core-compiler/src/index.ts', import.meta.url), 'utf8');
  assert.match(index, /from "\.\/runtime-entry\.js"/);
  const cli = readFileSync(new URL('../../packages-ts/galerina-core-cli/src/core-command.ts', import.meta.url), 'utf8');
  assert.match(cli, /import \{ spawn \} from "node:child_process"/);
  assert.match(cli, /result = await runNodeCommandUnderPassiveSession\(args, context\.cwd\)/);
});

test('synchronous governed-runtime seam has no in-repository production caller', () => {
  const runtimeSource = fileURLToPath(new URL('../../packages-ts/galerina-core-runtime/src/', import.meta.url));
  const productionSources = sourcesWithExtension(runtimeSource, '.ts');
  const calls = [];
  for (const path of productionSources) {
    const source = readFileSync(path, 'utf8');
    for (const match of source.matchAll(/\bcreateGovernedRuntimeExecutor\s*\(/g)) {
      const prefix = source.slice(Math.max(0, match.index - 24), match.index);
      if (/function\s+$/.test(prefix)) continue;
      calls.push(relative(runtimeSource, path).replaceAll('\\', '/'));
    }
  }
  assert.deepEqual(calls, [], 'production callers need passive-supervisor admission before this seam is supported');
});

test('developer CLI user-code execution runs under the core passive session', () => {
  const cli = readFileSync(new URL('../../packages-ts/galerina-core-cli/src/core-command.ts', import.meta.url), 'utf8');
  assert.match(cli, /result = await runNodeCommandUnderPassiveSession\(args, context\.cwd\)/);
  assert.match(cli, /runPassiveSession\("cpu", \(signal\) => runNodeCommand\(args, cwd, signal\)\)/);
  assert.match(cli, /signal\?\.addEventListener\("abort", terminate/);
  assert.match(cli, /if \(signal\?\.aborted\) terminate\(\)/);
  assert.match(cli, /child\.kill\(\)/);
  assert.match(cli, /signal\?\.removeEventListener\("abort", terminate\)/);
});

function sourcesWithExtension(dir, extension) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesWithExtension(path, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [path] : [];
  });
}
