import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRetries } from './retry.ts';

test('returns the first successful result without waiting', async () => {
  let calls = 0;
  const result = await withRetries(async () => ++calls, { sleep: async () => {} });
  assert.equal(result, 1);
  assert.equal(calls, 1);
});

test('retries failed attempts and returns when one succeeds', async () => {
  let calls = 0;
  const waits: number[] = [];
  const result = await withRetries(
    async () => {
      if (++calls < 3) throw new Error('timeout');
      return 'ok';
    },
    { attempts: 3, delayMs: 100, sleep: async (ms) => { waits.push(ms); } },
  );
  assert.equal(result, 'ok');
  assert.equal(calls, 3);
  assert.deepEqual(waits, [100, 300]);
});

test('throws the last error after all attempts fail', async () => {
  let calls = 0;
  await assert.rejects(
    withRetries(async () => { calls++; throw new Error(`fail ${calls}`); }, { attempts: 3, sleep: async () => {} }),
    /fail 3/,
  );
  assert.equal(calls, 3);
});
