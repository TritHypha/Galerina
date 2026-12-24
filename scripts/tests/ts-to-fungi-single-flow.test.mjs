import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { classifyTypeScriptSource } from '../lib/ts-to-fungi-sandbox/classifier.mjs';
import { lowerClassifiedSymbol } from '../lib/ts-to-fungi-sandbox/lowerer.mjs';
import { buildCompilerEvidence, buildPhysicalEvidence } from '../lib/ts-to-fungi-sandbox/evidence.mjs';

// Synthetic admission tests conversion only; it does not qualify hardware.
mock.module(new URL('../../packages/fungi/core/compute-pacing/passive-supervisor.mjs', import.meta.url), {
  exports: {
    async runPassiveSession(_kind, operation) { return operation(new AbortController().signal); },
    async runPassiveSlice(_kind, operation) { return operation(new AbortController().signal); },
  },
});

test('one source symbol retains its flow documentation and value', async () => {
  const file = 'packages-ts/galerina-core-compute/src/scheduling/responsibilities.ts';
  const source = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
  const classified = classifyTypeScriptSource({ source, file, symbol: 'COMPUTE_AUDIT_SCHEMA_VERSION' });
  assert.equal(classified.outcome, 'SUPPORTED');
  const candidate = lowerClassifiedSymbol(classified);
  for (const marker of ['// @cause', '// @effect', 'contract {', 'intent {', 'pure flow'])
    assert.ok(candidate.source.includes(marker), `missing ${marker}`);
  const compiler = await buildCompilerEvidence({ ...candidate, file: 'sandbox/schema.fungi' });
  assert.equal(compiler.green, true, JSON.stringify(compiler));
  assert.equal(compiler.executedValues[0], 'galerina.compute.audit-event.v0.1');
  const physical = await buildPhysicalEvidence({ root: fileURLToPath(new URL('../..', import.meta.url)), ...candidate });
  assert.equal(physical.green, true);
  assert.equal(physical.authorityReleased, false);
});
