import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeProgress,
  flattenLessons,
  formatDuration,
  isHttpUrl,
  matchesSearch,
  moduleCounts,
  neighbors,
  parseLessonId,
  normalizeText,
  pickInitialLesson,
  remainingMinutes,
  sumMinutes,
  type PortalLesson,
  type PortalModule,
} from './lessonNav.ts';

const lesson = (id: number, moduleId: number, completed = false): PortalLesson => ({
  id,
  moduleId,
  position: id,
  title: `L${id}`,
  body: '',
  videoUrl: null,
  youtubeId: null,
  durationMinutes: null,
  completed,
});
const modules: PortalModule[] = [
  { id: 1, position: 1, title: 'A', lessons: [lesson(10, 1, true), lesson(11, 1, true)] },
  { id: 2, position: 2, title: 'B', lessons: [] },
  { id: 3, position: 3, title: 'C', lessons: [lesson(30, 3), lesson(31, 3)] },
];

describe('lessonNav', () => {
  const flat = flattenLessons(modules);

  it('flattens across modules keeping order and module data', () => {
    assert.deepEqual(flat.map((l) => l.id), [10, 11, 30, 31]);
    assert.equal(flat[2].moduleTitle, 'C');
    assert.equal(flat[3].index, 3);
  });

  it('picks requested, then last, then first pending, then first', () => {
    assert.equal(pickInitialLesson(flat, 31, 10)?.id, 31);
    assert.equal(pickInitialLesson(flat, 999, 11)?.id, 11);
    assert.equal(pickInitialLesson(flat, null, null)?.id, 30);
    assert.equal(pickInitialLesson(flat.map((l) => ({ ...l, completed: true })), null, null)?.id, 10);
    assert.equal(pickInitialLesson([], 1, 1), null);
  });

  it('finds neighbors across modules', () => {
    assert.equal(neighbors(flat, 11).next?.id, 30);
    assert.equal(neighbors(flat, 30).prev?.id, 11);
    assert.equal(neighbors(flat, 10).prev, null);
    assert.equal(neighbors(flat, 31).next, null);
    assert.deepEqual(neighbors(flat, 5), { prev: null, next: null });
  });

  it('computes progress and per-module counts', () => {
    assert.deepEqual(computeProgress(flat), { completed: 2, total: 4, percent: 50 });
    assert.deepEqual(computeProgress([]), { completed: 0, total: 0, percent: 0 });
    assert.deepEqual(moduleCounts(modules)[1], { completed: 2, total: 2 });
    assert.deepEqual(moduleCounts(modules)[2], { completed: 0, total: 0 });
  });

  it('parses ids, durations and urls defensively', () => {
    assert.equal(parseLessonId('42'), 42);
    assert.equal(parseLessonId('4x'), null);
    assert.equal(parseLessonId(null), null);
    assert.equal(formatDuration(45), '45 min');
    assert.equal(formatDuration(120), '2 h');
    assert.equal(formatDuration(95), '1 h 35 min');
    assert.equal(formatDuration(null), '');
    assert.equal(isHttpUrl('https://x.com/a'), true);
    assert.equal(isHttpUrl('javascript:alert(1)'), false);
    assert.equal(isHttpUrl('nope'), false);
  });
});

describe('study helpers', () => {
  it('computes remaining minutes from pending lessons only', () => {
    const l = (completed: boolean, durationMinutes: number | null) => ({ completed, durationMinutes });
    assert.equal(remainingMinutes([l(true, 30), l(false, 20), l(false, 15)]), 35);
    assert.equal(remainingMinutes([l(true, 30), l(false, null)]), null);
    assert.equal(remainingMinutes([]), null);
  });

  it('sums all minutes', () => {
    const m: PortalModule[] = [
      { id: 1, position: 1, title: 'M', lessons: [{ ...lesson(1, 1), durationMinutes: 10 }, lesson(2, 1)] },
      { id: 2, position: 2, title: 'N', lessons: [{ ...lesson(3, 2), durationMinutes: 5 }] },
    ];
    assert.equal(sumMinutes(m), 15);
    assert.equal(formatDuration(200), '3 h 20 min');
  });

  it('searches without accents or case', () => {
    assert.equal(normalizeText('  Automatización  '), 'automatizacion');
    assert.equal(matchesSearch('Automatización con n8n', 'AUTOMATIZACION n8n'), true);
    assert.equal(matchesSearch('Backend', 'front'), false);
    assert.equal(matchesSearch('x', '   '), true);
  });
});