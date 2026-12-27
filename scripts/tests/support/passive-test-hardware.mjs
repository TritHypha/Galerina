import { mock } from 'node:test';

// Tests can explicitly select synthetic readings with Node's module-mock flag.
// Normal test runs use the real provider and report unavailable hardware.
export async function qualifyTestHardware() {
  const source = new URL('../../../packages/fungi/core/generic-hardware-evidence/host/supervisor-provider.mjs', import.meta.url);
  if (process.execArgv.includes('--experimental-test-module-mocks')) {
    mock.module(source, { namedExports: { createSupervisorProvider: () => ({
      async read() { return { ok: true, verdict: 1, at: performance.now(), cpu: { utilPct: 0 } }; },
      async close() {},
    }) } });
    // Synthetic readings exercise unit gates only. They cannot qualify real
    // GPU/native integration tests or certify the physical device.
    return false;
  }
  const [{ createSupervisorProvider }, { startLiveHardwareEvidenceService }] = await Promise.all([
    import(source.href),
    import('../../../packages/fungi/core/generic-hardware-evidence/host/index.mjs'),
  ]);
  const probe = createSupervisorProvider(() => startLiveHardwareEvidenceService(), 'cpu');
  try {
    const sample = await probe.read();
    return sample.ok === true && sample.verdict === 1;
  } finally { await probe.close(); }
}
