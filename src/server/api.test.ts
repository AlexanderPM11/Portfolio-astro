import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { apiFetch, currentUser, forwardedHeaders, isValidResetToken } from './api.ts';
import { logout, profileAction } from './bff.ts';
import { proxyRequest } from './proxy.ts';

type Call = { url: string; method: string; headers: Headers; body: unknown };

const realFetch = globalThis.fetch;
let calls: Call[] = [];
let answer: (call: Call) => Response = () => new Response(null, { status: 204 });

const fakeFetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const call: Call = {
    url: String(input),
    method: init.method ?? 'GET',
    headers: new Headers(init.headers),
    body: init.body,
  };
  calls.push(call);
  return answer(call);
};

beforeEach(() => {
  calls = [];
  answer = () => new Response(null, { status: 204 });
  process.env.API_URL = 'http://api.internal:8080/';
  globalThis.fetch = fakeFetch as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.API_URL;
});

const SITE = 'http://localhost:4321';
const form = (fields: Record<string, string | Blob>, headers: Record<string, string> = {}, path = '/api/x') => {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => (typeof value === 'string' ? data.append(key, value) : data.append(key, value, 'f.png')));
  return new Request(`${SITE}${path}`, { method: 'POST', body: data, headers });
};
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });
const location = (res: Response) => res.headers.get('location');

describe('header forwarding', () => {
  it('forwards the cookie and rebuilds X-Forwarded-*', async () => {
    const request = new Request(`${SITE}/portal`, {
      headers: {
        cookie: 'session=abc',
        host: 'localhost:4321',
        origin: 'http://evil.test',
        'x-forwarded-for': '203.0.113.9, 10.0.0.1',
        'x-forwarded-proto': 'javascript',
      },
    });
    await apiFetch(request, '/api/auth/me');
    const [call] = calls;
    assert.equal(call.url, 'http://api.internal:8080/api/auth/me');
    assert.equal(call.headers.get('cookie'), 'session=abc');
    assert.equal(call.headers.get('x-forwarded-for'), '203.0.113.9');
    assert.equal(call.headers.get('x-forwarded-proto'), 'http');
    assert.equal(call.headers.get('x-forwarded-host'), 'localhost:4321');
    assert.equal(call.headers.get('origin'), null);
    assert.equal(call.headers.get('host'), null);
  });

  it('marks https when the edge proxy says so', () => {
    const request = new Request(`${SITE}/`, { headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'site.dev' } });
    const headers = forwardedHeaders(request);
    assert.equal(headers.get('x-forwarded-proto'), 'https');
    assert.equal(headers.get('x-forwarded-host'), 'site.dev');
    assert.equal(headers.get('cookie'), null);
  });

  it('currentUser returns the user, null for anonymous and null when the API is down', async () => {
    const withCookie = new Request(`${SITE}/`, { headers: { cookie: 'session=abc' } });
    answer = () => json(200, { user: { name: 'Ana', email: 'a@b.co', role: 'admin', avatar: true } });
    assert.equal((await currentUser(withCookie))?.role, 'admin');
    assert.equal(await currentUser(new Request(`${SITE}/`)), null);
    assert.equal(calls.length, 1, 'no cookie means no API call');
    answer = () => {
      throw new Error('ECONNREFUSED');
    };
    assert.equal(await currentUser(withCookie), null);
  });

  it('validates a reset token through the API', async () => {
    answer = () => json(200, { valid: true });
    assert.equal(await isValidResetToken(new Request(`${SITE}/`), 'a b'), true);
    assert.equal(calls[0].url, 'http://api.internal:8080/api/auth/reset/validate?token=a%20b');
    assert.equal(await isValidResetToken(new Request(`${SITE}/`), ''), false);
  });
});

describe('proxy', () => {
  it('streams the body, replaces X-Forwarded-* and passes every Set-Cookie through', async () => {
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.append('set-cookie', 'session=1; Path=/; HttpOnly');
    headers.append('set-cookie', 'other=2; Path=/');
    headers.set('cache-control', 'private, no-store');
    headers.set('x-secret-internal', 'nope');
    answer = () => new Response('{"ok":true}', { status: 201, headers });
    const request = new Request(`${SITE}/api/auth/login?x=1`, {
      method: 'POST',
      body: '{"email":"a"}',
      headers: { 'content-type': 'application/json', cookie: 'session=old', 'x-forwarded-for': '198.51.100.4', origin: SITE, host: 'localhost:4321' },
    });
    const res = await proxyRequest(request);
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.equal(res.headers.get('x-secret-internal'), null);
    assert.deepEqual(res.headers.getSetCookie(), ['session=1; Path=/; HttpOnly', 'other=2; Path=/']);
    assert.equal(await res.text(), '{"ok":true}');
    const [call] = calls;
    assert.equal(call.url, 'http://api.internal:8080/api/auth/login?x=1');
    assert.equal(call.headers.get('cookie'), 'session=old');
    assert.equal(call.headers.get('x-forwarded-for'), '198.51.100.4');
    assert.equal(call.headers.get('origin'), null);
    assert.equal(call.headers.get('content-type'), 'application/json');
  });

  it('rejects cross-site writes with 403 and never calls the API', async () => {
    const request = new Request(`${SITE}/api/chat`, { method: 'POST', body: '{}', headers: { origin: 'https://evil.test', host: 'localhost:4321' } });
    const res = await proxyRequest(request);
    assert.equal(res.status, 403);
    assert.equal(calls.length, 0);
  });

  it('lets GET through without an Origin check and answers 502 when the API is down', async () => {
    answer = () => {
      throw new Error('boom');
    };
    const res = await proxyRequest(new Request(`${SITE}/api/portal/mine`, { headers: { origin: 'https://other.test' } }));
    assert.equal(res.status, 502);
    assert.equal(calls.length, 1);
  });
});

describe('portal, profile and logout adapters', () => {
  const headers = { cookie: 'session=abc', origin: SITE, host: 'localhost:4321' };

  it('profile avatar error, success and name', async () => {
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]);
    answer = () => new Response(null, { status: 400 });
    assert.equal(location(await profileAction(form({ file: png }, headers), 'avatar')), '/portal/perfil?error=imagen');
    assert.equal(calls[0].method, 'PUT');
    assert.equal(calls[0].url, 'http://api.internal:8080/api/profile/avatar');
    assert.equal(location(await profileAction(form({}, headers), 'avatar')), '/portal/perfil?error=imagen');
    assert.equal(calls.length, 1, 'no file means no API call');
    answer = () => new Response(null, { status: 204 });
    assert.equal(location(await profileAction(form({ file: png }, headers), 'avatar')), '/portal/perfil?guardado=1');
    assert.equal(location(await profileAction(form({ name: 'A' }, headers), 'name')), '/portal/perfil?error=nombre');
    assert.equal(location(await profileAction(form({ name: 'Ana Gómez' }, headers), 'name')), '/portal/perfil?guardado=1');
    assert.equal(location(await profileAction(form({}, headers), 'avatar-remove')), '/portal/perfil?guardado=1');
    assert.equal(calls.at(-1)?.method, 'DELETE');
  });

  it('logout forwards the clearing Set-Cookie and redirects to /acceso', async () => {
    answer = () => new Response(null, { status: 204, headers: { 'set-cookie': 'session=; Max-Age=0; Path=/' } });
    const res = await logout(form({}, headers));
    assert.equal(res.status, 303);
    assert.equal(location(res), '/acceso');
    assert.deepEqual(res.headers.getSetCookie(), ['session=; Max-Age=0; Path=/']);
    answer = () => {
      throw new Error('down');
    };
    const offline = await logout(form({}, headers));
    assert.equal(location(offline), '/acceso');
    assert.match(offline.headers.get('set-cookie') ?? '', /Max-Age=0/);
  });
});
