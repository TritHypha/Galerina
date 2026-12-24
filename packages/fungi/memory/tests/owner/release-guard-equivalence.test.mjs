import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {link} from '../../wasm/link.mjs';
import {compile, sha} from '../../../core/tensor-plugin/wasm/build.mjs';
import {historicalAdmission} from './historical-policy.mjs';

test('strict release guard rewrite reproduces the previously pinned policy', async () => {
  const current = link();
  const start = current.indexOf('pure flow releaseGuard(');
  const end = current.indexOf('\n}', current.indexOf('\n{', start)) + 2;
  assert.ok(start >= 0 && end > start);
  const guard = current.slice(start, end);
  let prior = guard;
  for (const name of ['independentAuthToken', 'preparedCustodyToken',
    'emptyObligationSetToken', 'consumedAuthorityToken', 'currentValidityToken']) {
    const flat = '  if ' + name + ' != 0 && ' + name + ' != 1 {\n    return ownerFinish(11, true)\n  }';
    const nested = '  if ' + name + ' != 0 {\n    if ' + name + ' != 1 {\n' +
      '      return ownerFinish(11, true)\n    }\n  }';
    assert.equal(prior.split(flat).length, 2);
    prior = prior.replace(flat, nested);
  }
  const flat = '  if cleanupEvidence != 0 && cleanupEvidence != 1 && cleanupEvidence != 2 && cleanupEvidence != 3 && cleanupEvidence != 4 {\n    return ownerFinish(11, true)\n  }';
  const nested = '  if cleanupEvidence != 0 {\n    if cleanupEvidence != 1 {\n' +
    '      if cleanupEvidence != 2 {\n        if cleanupEvidence != 3 {\n' +
    '          if cleanupEvidence != 4 {\n            return ownerFinish(11, true)\n' +
    '          }\n        }\n      }\n    }\n  }';
  assert.equal(prior.split(flat).length, 2);
  prior = prior.replace(flat, nested);
  const last = '  if cleanupEvidence == 0 && emptyObligationSetToken == 0 {\n    return ownerFinish(2, true)\n  }';
  assert.equal(prior.split(last).length, 2);
  prior = prior.replace(last, '  if cleanupEvidence == 0 {\n    if emptyObligationSetToken == 0 {\n' +
    '      return ownerFinish(2, true)\n    }\n  }');
  const generationStart = current.indexOf('/// The K3 verdict for a generation transition');
  const generationEnd = current.indexOf('pure flow ownerOpsK3(', generationStart);
  assert.ok(generationStart >= 0 && generationEnd > generationStart);
  const withoutGeneration = current.slice(0, generationStart) + current.slice(generationEnd);
  const admission = withoutGeneration.indexOf('pure flow ownerAdmissionK3(');
  const evidenceGuard = withoutGeneration.indexOf('  if evidence < 0 { return 0 }', admission);
  assert.ok(admission >= 0 && evidenceGuard > admission);
  // Reconstruct the historical admission behavior before comparing its pin.
  const priorPolicy = withoutGeneration.slice(0, evidenceGuard) +
    '  if cli == -128 { return 0 }\n  if reply == -128 { return 0 }\n  if restart == -128 { return 0 }\n' +
    withoutGeneration.slice(evidenceGuard);
  const before = await compile(historicalAdmission(priorPolicy.slice(0, start) + prior + priorPolicy.slice(end)), 'owner-before.fungi');
  const after = await compile(current, 'owner-after.fungi');
  assert.equal(sha(before.wasm), 'e78dd7a6eba9e0faf04ff118543785c42b3c3bdc4a3b84e81e7085ed33619da4');
  assert.deepEqual(after.wasm, readFileSync(new URL('../../wasm/owner_policy.wasm', import.meta.url)));
  const values = [-2147483648, -2, -1, 0, 1, 2, 3, 4, 5, 2147483647];
  let cases = 0;
  function compare(row) {
    if (row.length === 6) {
      assert.equal(after.exports.releaseGuard(...row), before.exports.releaseGuard(...row));
      cases += 1;
      return;
    }
    for (const value of values) compare([...row, value]);
  }
  compare([]);
  assert.equal(cases, 1000000);
});
