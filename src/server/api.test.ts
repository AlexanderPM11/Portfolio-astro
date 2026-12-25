import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { apiFetch, currentUser, forwardedHeaders, getAdminCourse, isValidResetToken } from './api.ts';
import { adminAction, logout, portalRequest, profileAction } from './bff.ts';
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

  it('maps the camelCase API shapes to what the pages use', async () => {
    answer = () =>
      json(200, {
        course: { slug: 'c', title: 'C', summary: '', level: 'inicial', published: true },
        lessons: [{ id: 1, position: 1, title: 'L', body: 'b', videoUrl: 'https://v.test' }],
        files: [{ id: 'f1', kind: 'resource', lessonId: null, originalName: 'a.pdf', mime: 'application/pdf', size: 3 }],
        enrollments: [{ userId: 7, courseSlug: 'c', status: 'pending', name: 'N', email: 'n@x.co' }],
      });
    const detail = await getAdminCourse(new Request(`${SITE}/`), 'c');
    assert.equal(detail?.lessons[0].video_url, 'https://v.test');
    assert.equal(detail?.files[0].original_name, 'a.pdf');
    assert.equal(detail?.files[0].lesson_id, null);
    assert.equal(detail?.enrollments[0].user_id, 7);
    answer = () => json(404, { error: 'x' });
    assert.equal(await getAdminCourse(new Request(`${SITE}/`), 'zzz'), null);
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

describe('admin form adapter', () => {
  const admin = (fields: Record<string, string | Blob>, action: string) =>
    adminAction(form(fields, { cookie: 'session=abc', origin: SITE, host: 'localhost:4321' }, `/api/admin/${action}`), action);

  it('course-save creates a course and redirects to its page', async () => {
    answer = () => json(201, { slug: 'mi-curso', title: 'Mi curso' });
    const res = await admin({ title: 'Mi curso', summary: 's', level: 'avanzado', published: 'on' }, 'course-save');
    assert.equal(location(res), '/admin/mi-curso?guardado=1');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].url, 'http://api.internal:8080/api/admin/courses');
    assert.deepEqual(JSON.parse(String(calls[0].body)), { title: 'Mi curso', summary: 's', level: 'avanzado', published: true });
  });

  it('course-save updates an existing slug and maps 400/409 to error=datos', async () => {
    answer = () => json(200, { slug: 'mi-curso' });
    const ok = await admin({ slug: 'mi-curso', title: 'Mi curso', level: 'nada' }, 'course-save');
    assert.equal(location(ok), '/admin/mi-curso?guardado=1');
    assert.equal(calls[0].method, 'PUT');
    assert.equal(JSON.parse(String(calls[0].body)).level, 'inicial');
    answer = () => json(409, { error: 'existe' });
    assert.equal(location(await admin({ title: 'Mi curso' }, 'course-save')), '/admin?error=datos');
    assert.equal(location(await admin({ title: 'ab' }, 'course-save')), '/admin?error=datos');
  });

  it('lesson-add maps a bad title and an API refusal to error=leccion', async () => {
    assert.equal(location(await admin({ slug: 'c', title: 'x' }, 'lesson-add')), '/admin/c?error=leccion');
    assert.equal(calls.length, 0);
    answer = () => json(404, { error: 'no' });
    assert.equal(location(await admin({ slug: 'c', title: 'Lección uno', video_url: 'javascript:alert(1)' }, 'lesson-add')), '/admin/c?error=leccion');
    assert.equal(JSON.parse(String(calls[0].body)).videoUrl, null);
    answer = () => json(201, { id: 3 });
    assert.equal(location(await admin({ slug: 'c', title: 'Lección uno' }, 'lesson-add')), '/admin/c?guardado=1');
  });

  it('enroll sends userId or email and maps failures to error=acceso', async () => {
    answer = () => new Response(null, { status: 400 });
    assert.equal(location(await admin({ slug: 'c', status: 'active', email: ' A@B.co ' }, 'enroll')), '/admin/c?error=acceso');
    assert.deepEqual(JSON.parse(String(calls[0].body)), { email: 'a@b.co', status: 'active' });
    assert.equal(location(await admin({ slug: 'c', status: 'bogus' }, 'enroll')), '/admin/c?error=acceso');
    answer = () => new Response(null, { status: 204 });
    assert.equal(location(await admin({ slug: 'c', status: 'none', user_id: '9' }, 'enroll')), '/admin/c?guardado=1');
    assert.deepEqual(JSON.parse(String(calls[1].body)), { userId: 9, status: 'none' });
  });

  it('upload posts multipart and maps 400 to error=archivo', async () => {
    answer = () => new Response(null, { status: 400 });
    const res = await admin({ slug: 'c', kind: 'cover', file: new Blob([new Uint8Array([1, 2])]) }, 'upload');
    assert.equal(location(res), '/admin/c?error=archivo');
    assert.ok(calls[0].body instanceof FormData);
    assert.equal((calls[0].body as FormData).get('kind'), 'cover');
    assert.equal(calls[0].headers.get('content-type'), null);
  });

  it('401 goes to the login page and 403 is forbidden', async () => {
    answer = () => new Response(null, { status: 401 });
    assert.equal(location(await admin({ slug: 'c' }, 'course-delete')), '/acceso');
    answer = () => new Response(null, { status: 403 });
    assert.equal((await admin({ slug: 'c' }, 'course-delete')).status, 403);
  });

  it('refuses cross-site posts', async () => {
    const request = form({ slug: 'c' }, { origin: 'https://evil.test', host: 'localhost:4321' });
    assert.equal((await adminAction(request, 'course-delete')).status, 403);
    assert.equal(calls.length, 0);
  });
});

describe('portal, profile and logout adapters', () => {
  const headers = { cookie: 'session=abc', origin: SITE, host: 'localhost:4321' };

  it('portal request maps the API answer', async () => {
    answer = () => json(200, { status: 'pending' });
    assert.equal(location(await portalRequest(form({ slug: 'curso' }, headers))), '/portal?solicitud=ok');
    assert.equal(calls[0].url, 'http://api.internal:8080/api/portal/courses/curso/request');
    answer = () => json(200, { status: 'active' });
    assert.equal(location(await portalRequest(form({ slug: 'curso' }, headers))), '/portal/curso');
    answer = () => json(404, { error: 'no' });
    assert.equal(location(await portalRequest(form({ slug: 'nada' }, headers))), '/portal?solicitud=error');
    answer = () => new Response(null, { status: 401 });
    assert.equal(location(await portalRequest(form({ slug: 'curso' }, headers))), '/acceso');
  });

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
