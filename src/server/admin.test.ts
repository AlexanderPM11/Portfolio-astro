import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  ApiError,
  failureResponse,
  getCourseDetail,
  getStats,
  listPendingEnrollments,
  listStudents,
  requireAdmin,
  safeJson,
} from './admin.ts';
import { filterAndSort, formatMinutes, formatPrice, parsePrice, parseRequirements, readiness, validateFields } from '../scripts/admin/course-fields.ts';

type Call = { url: string; headers: Headers };

const realFetch = globalThis.fetch;
let calls: Call[] = [];
let answer: (call: Call) => Response = () => new Response(null, { status: 204 });

beforeEach(() => {
  calls = [];
  answer = () => new Response(null, { status: 204 });
  process.env.API_URL = 'http://api.internal:8080/';
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: String(input), headers: new Headers(init.headers) };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.API_URL;
});

const SITE = 'http://localhost:4321';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const signedIn = () => new Request(`${SITE}/admin`, { headers: { cookie: 'session=abc' } });

describe('admin data helpers', () => {
  it('forwards the session cookie and returns the camelCase body untouched', async () => {
    const stats = { courses: 2, publishedCourses: 1, students: 3, activeEnrollments: 2, pendingRequests: 1, lessons: 9, recent: [], topCourses: [] };
    answer = () => json(200, stats);
    assert.deepEqual(await getStats(signedIn()), stats);
    assert.equal(calls[0].url, 'http://api.internal:8080/api/admin/stats');
    assert.equal(calls[0].headers.get('cookie'), 'session=abc');
  });

  it('keeps only pending enrollments', async () => {
    answer = () =>
      json(200, [
        { userId: 1, courseSlug: 'a', status: 'pending', name: 'A', email: 'a@x.co' },
        { userId: 2, courseSlug: 'a', status: 'active', name: 'B', email: 'b@x.co' },
      ]);
    const rows = await listPendingEnrollments(signedIn());
    assert.deepEqual(rows.map((row) => row.userId), [1]);
  });

  it('encodes the slug and answers null on 404', async () => {
    answer = () => json(404, { error: 'x' });
    assert.equal(await getCourseDetail(signedIn(), 'a/b c'), null);
    assert.equal(calls[0].url, 'http://api.internal:8080/api/admin/courses/a%2Fb%20c');
  });

  it('throws an ApiError carrying the status for other failures', async () => {
    answer = () => json(500, { error: 'boom' });
    await assert.rejects(getCourseDetail(signedIn(), 'a'), (error: unknown) => error instanceof ApiError && error.status === 500);
  });

  it('searches students with an encoded term and trims it', async () => {
    answer = () => json(200, []);
    await listStudents(signedIn(), ' ana & co ');
    assert.equal(calls[0].url, 'http://api.internal:8080/api/admin/students?search=ana%20%26%20co');
    await listStudents(signedIn(), '   ');
    assert.equal(calls[1].url, 'http://api.internal:8080/api/admin/students');
  });
});

describe('admin gate', () => {
  it('redirects anonymous visitors to /acceso and never calls the API', async () => {
    const gate = await requireAdmin(new Request(`${SITE}/admin`));
    assert.ok('response' in gate);
    assert.equal(gate.response.status, 303);
    assert.equal(gate.response.headers.get('location'), '/acceso');
    assert.equal(calls.length, 0);
  });

  it('answers 403 for students and lets admins through', async () => {
    answer = () => json(200, { user: { name: 'Ana', email: 'a@b.co', role: 'student', avatar: false } });
    const student = await requireAdmin(signedIn());
    assert.ok('response' in student);
    assert.equal(student.response.status, 403);
    answer = () => json(200, { user: { name: 'Ana', email: 'a@b.co', role: 'admin', avatar: false } });
    const admin = await requireAdmin(signedIn());
    assert.ok('user' in admin);
  });

  it('maps API refusals to responses', () => {
    assert.equal(failureResponse(new ApiError('x', 401))?.headers.get('location'), '/acceso');
    assert.equal(failureResponse(new ApiError('x', 403))?.status, 403);
    assert.equal(failureResponse(new ApiError('x', 404))?.status, 404);
    assert.equal(failureResponse(new ApiError('x', 500)), null);
    assert.equal(failureResponse(new Error('x')), null);
  });
});

describe('course catalog fields', () => {
  it('keeps the new Course fields untouched from the API', async () => {
    const course = { slug: 'a', title: 'A', summary: '', description: '', level: 'inicial', published: true, area: 'frontend', outcome: 'x', audience: 'y', requirements: ['r'], price: { amount: 10, currency: 'USD' } };
    answer = () => json(200, { course, modules: [], files: [], enrollments: [] });
    const detail = await getCourseDetail(signedIn(), 'a');
    assert.deepEqual(detail?.course, course);
  });

  it('parses requirements, price and durations', () => {
    assert.deepEqual(parseRequirements(' a \r\n\n b\n'), ['a', 'b']);
    assert.equal(parsePrice(''), null);
    assert.equal(parsePrice('0'), null);
    assert.equal(parsePrice('abc'), null);
    assert.deepEqual(parsePrice('49,90'), { amount: 49.9, currency: 'USD' });
    assert.equal(formatPrice({ amount: 20, currency: 'USD' }), '20 USD');
    assert.equal(formatPrice(null), null);
    assert.equal(formatMinutes(200), '3 h 20 min');
    assert.equal(formatMinutes(60), '1 h');
    assert.equal(formatMinutes(45), '45 min');
    assert.equal(formatMinutes(0), null);
  });

  it('validates the limits', () => {
    const ok = { title: 'Curso', summary: '', outcome: '', audience: '', requirements: '', price: '' };
    assert.deepEqual(validateFields(ok), {});
    assert.ok(validateFields({ ...ok, title: 'ab' }).title);
    assert.ok(validateFields({ ...ok, outcome: 'x'.repeat(301) }).outcome);
    assert.ok(validateFields({ ...ok, audience: 'x'.repeat(301) }).audience);
    assert.ok(validateFields({ ...ok, requirements: Array(11).fill('r').join('\n') }).requirements);
    assert.ok(validateFields({ ...ok, requirements: 'x'.repeat(121) }).requirements);
    assert.ok(validateFields({ ...ok, price: 'gratis' }).price);
    assert.equal(validateFields({ ...ok, price: '-5' }).price, undefined);
  });

  it('flags published courses without lessons or cover (advisory)', () => {
    const items = readiness({ summary: 'corto', hasCover: false, lessonCount: 0, outcome: '', published: true });
    const by = Object.fromEntries(items.map((item) => [item.key, item]));
    assert.equal(by.lessons.warning, 'Publicado sin lecciones');
    assert.equal(by.cover.warning, 'Publicado sin portada');
    assert.equal(by.summary.ok, false);
    assert.equal(by.published.ok, true);
    const draft = readiness({ summary: 'un resumen largo', hasCover: false, lessonCount: 0, outcome: 'x', published: false });
    assert.equal(draft.find((item) => item.key === 'cover')?.warning, undefined);
  });

  it('filters by status and sorts', () => {
    const list = [
      { title: 'Beta', slug: 'beta', published: true, students: 1 },
      { title: 'alfa', slug: 'alfa', published: false, students: 5 },
      { title: 'Gamma', slug: 'gamma', published: true, students: 3 },
    ];
    assert.deepEqual(filterAndSort(list, '', 'published', 'recent').map((c) => c.slug), ['beta', 'gamma']);
    assert.deepEqual(filterAndSort(list, '', 'draft', 'recent').map((c) => c.slug), ['alfa']);
    assert.deepEqual(filterAndSort(list, '', 'all', 'title').map((c) => c.slug), ['alfa', 'beta', 'gamma']);
    assert.deepEqual(filterAndSort(list, '', 'all', 'students').map((c) => c.slug), ['alfa', 'gamma', 'beta']);
    assert.deepEqual(filterAndSort(list, 'GAM', 'all', 'recent').map((c) => c.slug), ['gamma']);
  });
});

describe('safeJson', () => {
  it('cannot close a script tag and round-trips', () => {
    const value = { t: '</script><script>alert(1)</script>', a: 'a&b ' };
    const text = safeJson(value);
    assert.ok(!text.includes('<'));
    assert.ok(!text.includes(' '));
    assert.deepEqual(JSON.parse(text), value);
  });
});
