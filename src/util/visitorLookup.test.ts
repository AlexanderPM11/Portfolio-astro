import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBot, lookupLocation, toVisitorData } from './visitorLookup.ts';

const real = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const bots = [
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36 (compatible; GoogleOther)',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'facebookexternalhit/1.1',
  'curl/8.4.0',
  '',
];

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

test('recognizes crawlers but not real browsers', () => {
  for (const ua of bots) assert.equal(isBot(ua), true, ua);
  assert.equal(isBot(real), false);
});

test('uses the first provider that answers', async () => {
  const calls: string[] = [];
  const fetchMock = (async (url: string) => {
    calls.push(url);
    if (url.includes('ipapi.co')) return ok({ error: true, reason: 'RateLimited' }, 429);
    // ipwho.is shape; the first provider (ipapi.co) was throttled.
    return ok({ success: true, ip: '1.2.3.4', city: 'Santo Domingo', region: 'Distrito Nacional', country: 'República Dominicana' });
  }) as unknown as typeof fetch;

  const data = await lookupLocation(fetchMock);
  assert.equal(calls.length, 2);
  assert.deepEqual(data, { ip: '1.2.3.4', city: 'Santo Domingo', region: 'Distrito Nacional', country: 'República Dominicana' });
});

test('returns null when every provider fails', async () => {
  const failing = (async () => { throw new Error('blocked'); }) as unknown as typeof fetch;
  assert.equal(await lookupLocation(failing), null);
  const empty = (async () => ok({ success: false })) as unknown as typeof fetch;
  assert.equal(await lookupLocation(empty), null);
});

test('fills missing fields with "No disponible"', () => {
  const base = { time: '17/12/2026', userAgent: real, language: 'es', page: '/blog/709' };
  assert.equal(toVisitorData(base, null).ip, 'No disponible');
  const data = toVisitorData(base, { ip: '1.2.3.4', city: '', region: 'Distrito Nacional', country: 'República Dominicana' });
  assert.equal(data.ip, '1.2.3.4');
  assert.equal(data.city, 'No disponible');
  assert.equal(data.region, 'Distrito Nacional');
});
