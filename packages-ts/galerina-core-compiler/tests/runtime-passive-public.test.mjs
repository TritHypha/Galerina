import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

let sessions = 0;
let slices = 0;
mock.module('../../../packages/fungi/core/compute-pacing/passive-supervisor.mjs', {
  namedExports: {
    async runPassiveSession(kind, operation) {
      assert.equal(kind, 'cpu');
      sessions++;
      return operation(new AbortController().signal);
    },
    async runPassiveSlice(kind, operation) {
      assert.equal(kind, 'cpu');
      slices++;
      return operation(new AbortController().signal);
    },
  },
});

const { run, serve, generateAttestationKey, verifyAttestation } = await import('../dist/index.js');
const compilerPublicSurface = await import('../dist/index.js');

test('package root does not expose raw execution or raw WASM invocation escape hatches', () => {
  for (const name of ['executeFlow', 'executeFlowSync', 'tryPureFlowSync', 'executeWASMFlow',
    'admitAndInstantiate', 'invokeAdmittedExport', 'createHostRuntime']) {
    assert.equal(Object.hasOwn(compilerPublicSurface, name), false, `${name} must stay behind the test harness`);
  }
});

test('package-root run executes in a supervised worker and preserves the runtime result', async () => {
  sessions = 0;
  const result = await run(`pure flow answer() -> Int { return 42 }`, 'passive-public.fungi', 'answer');
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  assert.equal(result.value?.__tag, 'int');
  assert.equal(result.value?.value, 42);
  assert.equal(sessions, 1);
});

test('package-root run refuses host crypto callbacks before worker dispatch', async () => {
  sessions = 0;
  const result = await run(`pure flow answer() -> Int { return 42 }`, 'passive-public.fungi', 'answer', new Map(), {
    cryptoProvider: { run: async () => ({ ok: false }) },
  });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0]?.code, 'FUNGI-PASSIVE-RUNTIME-REFUSED');
  assert.equal(sessions, 0);
});

test('attestation key stays in the host and signs the worker result under a CPU slice', async () => {
  sessions = 0;
  slices = 0;
  const keyPair = generateAttestationKey('passive-test-key');
  const result = await run(`pure flow answer() -> Int { return 42 }`, 'passive-attestation.fungi', 'answer', new Map(), {
    attestation: { keyPair, includeSource: false },
  });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  assert.equal(result.attestation?.signature?.keyId, keyPair.keyId);
  assert.equal(verifyAttestation(result.attestation, keyPair.publicKey), true);
  assert.equal(sessions, 1);
  assert.equal(slices, 1);
});

test('package-root serve dispatches each handler through the public supervised run', async () => {
  sessions = 0;
  const source = `
  flow answer(request: String) -> Result<String, ApiError> { return Ok("ok") }
route GET "/answer" { flow answer }
`;
  const server = await serve(source, 'passive-serve.fungi', { port: 0, host: '127.0.0.1' });
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/answer`);
    const body = await response.text();
    assert.equal(response.status, 200, body);
    assert.match(body, /ok/);
    assert.equal(sessions, 1);
  } finally {
    await server.close();
  }
});
