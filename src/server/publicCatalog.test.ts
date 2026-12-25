import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fetchPublicCourse, fetchPublicCourses } from './publicCatalog.ts';

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let urls: string[] = [];
let answer: () => Response | Promise<Response> = () => new Response('[]');

beforeEach(() => {
  urls = [];
  answer = () => new Response('[]');
  process.env.API_URL = 'http://api.internal:8080/';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return answer();
  }) as typeof fetch;
  console.warn = () => {};
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  delete process.env.API_URL;
});

const request = new Request('http://localhost:4321/cursos');
const item = (extra: Record<string, unknown> = {}) => ({
  slug: 'api-rest',
  title: 'API REST',
  summary: 'Resumen',
  description: 'Largo',
  area: 'backend',
  level: 'basico',
  mode: 'autoguiado',
  outcome: '',
  audience: null,
  requirements: ['Git'],
  syllabus: [{ title: 'Intro', topics: ['Hola', 'Adiós'] }, { title: 'Vacío', topics: [] }],
  availability: 'available',
  duration: '3 h 20 min',
  price: null,
  coverUrl: '/api/public/courses/api-rest/cover',
  lessonCount: 2,
  moduleCount: 2,
  ...extra,
});

describe('fetchPublicCourses', () => {
  it('maps PublicCourse to the static Course shape', async () => {
    answer = () => Response.json([item()]);
    const [course] = await fetchPublicCourses(request);
    assert.equal(urls[0], 'http://api.internal:8080/api/public/courses');
    assert.equal(course.slug, 'api-rest');
    assert.equal(course.source, 'portal');
    assert.equal(course.data.status, 'published');
    assert.equal(course.data.availability, 'available');
    assert.equal(course.data.mode, 'autoguiado');
    assert.equal(course.data.outcome, 'Resumen');
    assert.equal(course.data.audience, undefined);
    assert.equal(course.data.price, undefined);
    assert.deepEqual(course.data.cover, { src: '/api/public/courses/api-rest/cover', alt: 'Portada de API REST' });
    assert.deepEqual(course.data.syllabus, [{ title: 'Intro', topics: ['Hola', 'Adiós'] }, { title: 'Vacío' }]);
    assert.equal(course.data.duration, '3 h 20 min');
  });

  it('keeps price, audience and outcome when present and skips malformed items', async () => {
    answer = () =>
      Response.json([item({ price: { amount: 20, currency: 'USD' }, audience: 'Devs', outcome: 'Meta', coverUrl: null }), item({ area: 'otra' }), null]);
    const courses = await fetchPublicCourses(request);
    assert.equal(courses.length, 1);
    assert.deepEqual(courses[0].data.price, { amount: 20, currency: 'USD' });
    assert.equal(courses[0].data.audience, 'Devs');
    assert.equal(courses[0].data.outcome, 'Meta');
    assert.equal(courses[0].data.cover, undefined);
  });

  it('returns [] and never throws on HTTP errors, bad JSON or network failure', async () => {
    answer = () => new Response('boom', { status: 500 });
    assert.deepEqual(await fetchPublicCourses(request), []);
    answer = () => new Response('not json');
    assert.deepEqual(await fetchPublicCourses(request), []);
    answer = () => {
      throw new Error('ECONNREFUSED');
    };
    assert.deepEqual(await fetchPublicCourses(request), []);
  });
});

describe('fetchPublicCourse', () => {
  it('returns the course, or null on 404 and failures', async () => {
    answer = () => Response.json(item());
    assert.equal((await fetchPublicCourse(request, 'api-rest'))?.slug, 'api-rest');
    assert.equal(urls[0], 'http://api.internal:8080/api/public/courses/api-rest');
    answer = () => new Response(null, { status: 404 });
    assert.equal(await fetchPublicCourse(request, 'nope'), null);
    answer = () => {
      throw new Error('down');
    };
    assert.equal(await fetchPublicCourse(request, 'x'), null);
  });
});
