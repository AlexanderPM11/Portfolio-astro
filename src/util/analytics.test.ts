import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeProps } from './analytics.ts';
import { postInquiry } from './inquiryApi.ts';

test('only whitelisted public ids pass through analytics', () => {
  assert.deepEqual(
    sanitizeProps({ course: 'backend-csharp-dotnet', area: 'backend', kind: 'curso', email: 'a@b.co', message: 'hola' }),
    { course: 'backend-csharp-dotnet', area: 'backend', kind: 'curso' },
  );
});

test('values that are not public ids are dropped', () => {
  assert.deepEqual(sanitizeProps({ course: 'Ana Pérez <ana@example.com>', area: 'a'.repeat(80), kind: 5 }), {});
});

test('the own mail handler gets a JSON POST and any 2xx means accepted', async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const ok = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return { ok: true };
  }) as unknown as typeof fetch;
  assert.equal(await postInquiry('/api/inquiries', { name: 'Ana', email: 'a@b.co', subject: '[Curso] X', message: 'Hola' }, ok), true);
  assert.equal(seen[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(seen[0].init.body as string), { name: 'Ana', email: 'a@b.co', subject: '[Curso] X', message: 'Hola' });
});

test('a failed or unreachable handler is reported as not accepted', async () => {
  const bad = (async () => ({ ok: false })) as unknown as typeof fetch;
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  const payload = { name: 'Ana', email: 'a@b.co', subject: 's', message: 'm' };
  assert.equal(await postInquiry('/x', payload, bad), false);
  assert.equal(await postInquiry('/x', payload, down), false);
});
