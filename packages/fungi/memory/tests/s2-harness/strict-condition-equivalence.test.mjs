import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DIVERGENT, flowsOf, sha} from './clash-table.mjs';

// Reconstruct the previously reviewed nested branches. Exact historical body
// hashes prove that the only changes to these pinned flows are the stated
// conjunction rewrites. Both operands are integer comparisons of one binding.
const previous = {
  'auth-verify-route.fungi': {
    mintOperation: '514c4beb500566a85faaf48c257f83c1564766bf8f8770f5e763c4fb809a42d2',
    applyClock: '0c238a28b58969388547dda6fdd8e7237c77e17d17e6345bac5f5588a6ffac31',
  },
  'kernel.fungi': {
    mintOperation: '81c4c5f892613fe715ceb44d858d47e3ae1ebc1767a04818f121d17f6b188e48',
    applyClock: '90f558d0c6dfd19ab4329ef5b70f58c925aca54722538186b3c45d329ed13565',
  },
};

test('the reviewed strict rewrites preserve the pinned flow bodies', () => {
  for (const [unit, pins] of Object.entries(previous)) {
    const source = readFileSync(new URL('../../src/' + unit, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    let restored = source;
    for (const name of ['randomnessPresentToken', 'callerMintToken', 'clockPresent']) {
      const flat = '  if ' + name + ' != 0 && ' + name + ' != 1 {\n    return finish(11, true)\n  }';
      const nested = '  if ' + name + ' != 0 {\n    if ' + name + ' != 1 {\n' +
        '      return finish(11, true)\n    }\n  }';
      assert.equal(restored.split(flat).length, 2);
      restored = restored.replace(flat, nested);
    }
    const oldFlows = flowsOf(restored);
    const newFlows = flowsOf(source);
    for (const [name, pin] of Object.entries(pins)) {
      assert.equal(sha(oldFlows.get(name)[0]), pin);
      assert.equal(sha(newFlows.get(name)[0]), DIVERGENT.get(name).sha[unit]);
    }
  }
});
