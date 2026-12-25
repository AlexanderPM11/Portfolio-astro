import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiError } from './api.ts';
import { getCourse, listCourses, safeJson } from './portal.ts';

const realFetch = globalThis.fetch;
let urls: string[] = [];
let answer: () => Response = () => new Response(null, { status: 204 });

beforeEach(() => {
  urls = [];
  process.env.API_URL = 'http://api.internal:8080/';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return answer();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.API_URL;
});

const req = new Request('http://localhost:4321/portal', { headers: { cookie: 's=1' } });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('portal data helpers', () => {
  it('lists courses from the API as-is', async () => {
    answer = () => json(200, [{ slug: 'a', title: 'A', access: null }]);
    const courses = await listCourses(req);
    assert.equal(courses[0].slug, 'a');
    assert.equal(urls[0], 'http://api.internal:8080/api/portal/courses');
  });

  it('throws ApiError when the list fails', async () => {
    answer = () => json(500, { error: 'x' });
    await assert.rejects(listCourses(req), (e: unknown) => e instanceof ApiError && e.status === 500);
  });

  it('returns null for 404 and 403, detail otherwise', async () => {
    answer = () => json(404, { error: 'no' });
    assert.equal(await getCourse(req, 'x'), null);
    answer = () => json(403, {});
    assert.equal(await getCourse(req, 'x'), null);
    answer = () => json(200, { course: { slug: 'x' }, modules: [], progress: { completed: 0, total: 0, percent: 0 }, lastLessonId: null });
    const detail = await getCourse(req, 'a b');
    assert.deepEqual(detail?.files, []);
    assert.equal(detail?.cover, null);
    assert.ok(urls.at(-1)?.endsWith('/api/portal/courses/a%20b'));
  });

  it('rejects a malformed detail body', async () => {
    answer = () => json(200, { nope: true });
    await assert.rejects(getCourse(req, 'x'), ApiError);
  });

  it('escapes < in embedded JSON', () => {
    const out = safeJson({ t: '</script><b>' });
    assert.ok(!out.includes('<'));
    assert.equal(JSON.parse(out).t, '</script><b>');
  });
});
