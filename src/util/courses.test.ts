import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCourses,
  filterOptions,
  formatDate,
  formatPrice,
  inquiryContextForCourse,
  inquiryLabelFor,
  isPublished,
  mergeCatalog,
  parseOption,
  publishedCourses,
  relatedCourses,
  safeExternalUrl,
  type Course,
  type CourseData,
} from './courses.ts';

const make = (slug: string, over: Partial<CourseData> = {}): Course => ({
  slug,
  data: {
    title: slug,
    summary: 'Resumen suficiente',
    area: 'backend',
    level: 'basico',
    mode: 'mixto',
    outcome: 'Resultado suficiente',
    requirements: [],
    syllabus: [{ title: 'Uno' }],
    status: 'published',
    availability: 'available',
    ...over,
  },
});

test('mergeCatalog: static wins on slug collisions, available first, stable order', () => {
  const statics = [make('s-closed', { availability: 'closed' }), make('dup', { title: 'static' })];
  const extra = [make('dup', { title: 'portal' }), make('p1'), make('p2')];
  const merged = mergeCatalog(statics, extra);
  assert.deepEqual(merged.map((c) => c.slug), ['dup', 'p1', 'p2', 's-closed']);
  assert.equal(merged[0].data.title, 'static');
});

test('drafts and published courses without availability never count as published', () => {
  const list = [
    make('a'),
    make('draft', { status: 'draft' }),
    make('no-availability', { availability: undefined }),
  ];
  assert.deepEqual(publishedCourses(list).map((c) => c.slug), ['a']);
  assert.equal(isPublished(list[1]), false);
});

test('an empty price is never rendered as free', () => {
  assert.equal(formatPrice(undefined), null);
  assert.equal(formatPrice({ amount: 0, currency: 'USD' }), null);
  assert.match(formatPrice({ amount: 49, currency: 'USD' })!, /49/);
});

test('dates are formatted in Spanish and invalid ones are omitted', () => {
  assert.match(formatDate('2027-03-15')!, /15 de marzo de 2027/);
  assert.equal(formatDate('mañana'), null);
  assert.equal(formatDate(undefined), null);
});

test('availability picks the inquiry context and label', () => {
  assert.deepEqual(inquiryContextForCourse(make('x', { title: 'T' })), { kind: 'curso', title: 'T' });
  assert.equal(inquiryContextForCourse(make('x', { availability: 'upcoming' })).kind, 'proxima-edicion');
  assert.equal(inquiryContextForCourse(make('x', { availability: 'closed' })).kind, 'curso-cerrado');
  assert.equal(inquiryLabelFor('available'), 'Preguntar por este curso');
  assert.equal(inquiryLabelFor('upcoming'), 'Consultar próxima edición');
});

test('only https links are offered', () => {
  assert.equal(safeExternalUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(safeExternalUrl('http://example.com'), null);
  assert.equal(safeExternalUrl('javascript:alert(1)'), null);
  assert.equal(safeExternalUrl(undefined), null);
});

test('filters ignore invalid values and can produce no results', () => {
  const list = [make('a'), make('b', { area: 'frontend', level: 'avanzado' })];
  assert.equal(parseOption('hack', ['backend', 'frontend'] as const), null);
  assert.deepEqual(filterCourses(list, { area: 'frontend' }).map((c) => c.slug), ['b']);
  assert.deepEqual(filterCourses(list, { area: 'frontend', level: 'basico' }), []);
  assert.equal(filterOptions(list).show, true);
  assert.equal(filterOptions([make('a'), make('c')]).show, false);
});

test('a course relates to a post only through an explicit topic', () => {
  const list = [make('a', { blogTopics: ['dotnet'] }), make('b')];
  assert.deepEqual(relatedCourses(list, ['dotnet']).map((c) => c.slug), ['a']);
  assert.deepEqual(relatedCourses(list, ['otro']), []);
  assert.deepEqual(relatedCourses([make('c', { blogTopics: ['Automatización'] })], ['automatizacion']).length, 1);
});
