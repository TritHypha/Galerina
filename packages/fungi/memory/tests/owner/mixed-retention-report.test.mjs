import test from 'node:test';
import assert from 'node:assert/strict';
import {summariseMixedRetention} from './mixed-retention-report.mjs';

function fixture() {
  const lines = [];
  for (let epoch = 1; epoch <= 32; epoch++) {
    for (const stage of ['start', 'held', 'dropped']) {
      if (epoch === 32 && stage === 'held') {
        lines.push(JSON.stringify({stage: 'peak', epoch, issued: 4096, exit: 1}));
      }
      lines.push(JSON.stringify({stage, epoch, issued: (epoch - Number(stage === 'start')) * 128,
        rss: 100, heapUsed: 20, external: 5, arrayBuffers: 2, disk: 30, charged: 4}));
    }
  }
  for (let epoch = 33; epoch <= 36; epoch++) {
    lines.push(JSON.stringify({stage: 'full', epoch, issued: 4096,
      rss: 110, heapUsed: 21, external: 5, arrayBuffers: 2, disk: 31, charged: 4}));
  }
  lines.push('Mixed retention observations complete 4096');
  return lines;
}

test('summarises complete mixed retention measurements by stage', () => {
  const result = summariseMixedRetention(fixture().join('\n'));
  assert.equal(result.exit, 1);
  assert.equal(result.samples, 100);
  assert.equal(result.byStage.held.samples, 32);
  assert.deepEqual(result.byStage.full.rss, {min: 110, max: 110});
});

test('refuses partial, malformed, reordered and duplicated observations', () => {
  const lines = fixture();
  assert.equal(summariseMixedRetention(lines.slice(0, -1).join('\n')).exit, -1);
  assert.equal(summariseMixedRetention(['{', ...lines].join('\n')).exit, -1);
  assert.equal(summariseMixedRetention([lines[1], lines[0], ...lines.slice(2)].join('\n')).exit, -1);
  assert.equal(summariseMixedRetention([...lines, lines.at(-1)].join('\n')).exit, -1);
  const bad = JSON.parse(lines[0]);
  bad.rss = -1;
  assert.equal(summariseMixedRetention([JSON.stringify(bad), ...lines.slice(1)].join('\n')).exit, -1);
});
