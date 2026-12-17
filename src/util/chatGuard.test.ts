import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, parseChatRequest } from './chatGuard.ts';

const body = (content: unknown, sessionId: unknown = '1718000000000') => ({
  messages: [{ role: 'user', content }],
  sessionId,
});

test('accepts the last message and a valid session id', () => {
  assert.deepEqual(parseChatRequest(body(' hola ')), { chatInput: 'hola', sessionId: '1718000000000' });
});

test('rejects malformed, empty or oversized input', () => {
  for (const bad of [null, {}, { messages: [] }, body(''), body(5), body('a'.repeat(2001))]) {
    assert.equal(parseChatRequest(bad), null);
  }
});

test('rejects a missing or unsafe session id', () => {
  for (const id of [null, '', 'a b', 'x'.repeat(65)]) {
    assert.equal(parseChatRequest(body('hola', id)), null);
  }
});

test('limits each key within the window and recovers afterwards', () => {
  const allow = createRateLimiter(2, 1000);
  assert.equal(allow('a', 0), true);
  assert.equal(allow('a', 1), true);
  assert.equal(allow('a', 2), false);
  assert.equal(allow('b', 2), true);
  assert.equal(allow('a', 1002), true);
});
