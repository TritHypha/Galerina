import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyCpuEvidence } from '../../packages/fungi/core/hardware-sensor-plugin/cpu-evidence.mjs';

test('signed device readings bind issuer, device, challenge and freshness', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const nonce = 'a'.repeat(64);
  const anchors = { fixture: { publicKey, device: 'test-device', model: 'test-cpu' } };
  const fields = ['galerina-cpu-v1', 'fixture', 'test-device', 'test-cpu', nonce, 52, 35, 3600, 0, 10];
  const frame = values => {
    const bytes = Buffer.from(JSON.stringify(values));
    return bytes.toString('base64') + '.' + sign(null, bytes, privateKey).toString('base64');
  };
  assert.deepEqual(verifyCpuEvidence(frame(fields), nonce, anchors), [52, 35, 3600, 0, 10]);
  assert.throws(() => verifyCpuEvidence(frame(fields), 'b'.repeat(64), anchors));
  for (const [index, value] of [[1, 'unknown'], [2, 'other'], [3, 'other'], [5, -1], [8, 2], [9, 1001]]) {
    const changed = [...fields]; changed[index] = value;
    assert.throws(() => verifyCpuEvidence(frame(changed), nonce, anchors));
  }
  const [body, signature] = frame(fields).split('.');
  const corrupt = Buffer.from(signature, 'base64'); corrupt[0] ^= 1;
  assert.throws(() => verifyCpuEvidence(body + '.' + corrupt.toString('base64'), nonce, anchors));
  assert.throws(() => verifyCpuEvidence(body + '=.' + signature, nonce, anchors));
});
