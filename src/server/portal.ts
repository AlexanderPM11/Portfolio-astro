import { apiFetch, ApiError } from './api.ts';
import type { PortalModule, Progress } from '../util/lessonNav.ts';

// SSR data helpers for the student portal. Shapes are the API's camelCase JSON, unchanged.

export type Level = 'inicial' | 'intermedio' | 'avanzado' | string;

export type PortalCourseItem = {
  slug: string;
  title: string;
  summary: string;
  level: Level;
  published: boolean;
  access: 'pending' | 'active' | null;
  coverId: string | null;
  progress: Progress | null;
  lastLessonId: number | null;
  lessonCount: number;
  totalMinutes: number;
};

export type PortalFile = {
  id: string;
  kind: 'cover' | 'resource';
  lessonId: number | null;
  originalName: string;
  mime: string;
  size: number;
};

export type PortalCourseDetail = {
  course: { slug: string; title: string; summary: string; description: string; level: Level; published: boolean };
  modules: PortalModule[];
  files: PortalFile[];
  cover: PortalFile | null;
  progress: Progress;
  lastLessonId: number | null;
  lessonCount: number;
  totalMinutes: number;
};

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

export const listCourses = async (request: Request): Promise<PortalCourseItem[]> => {
  const path = '/api/portal/courses';
  const res = await apiFetch(request, path);
  if (!res.ok) throw new ApiError(`La API respondiÃ³ ${res.status} en ${path}`, res.status);
  const data = (await res.json().catch(() => null)) as PortalCourseItem[] | null;
  if (!Array.isArray(data)) throw new ApiError(`Respuesta no vÃ¡lida en ${path}`, 502);
  return data.map((item) => ({ ...item, lessonCount: count(item.lessonCount), totalMinutes: count(item.totalMinutes) }));
};

// null when the course does not exist or the user has no access (404/401/403).
export const getCourse = async (request: Request, slug: string): Promise<PortalCourseDetail | null> => {
  const path = `/api/portal/courses/${encodeURIComponent(slug)}`;
  const res = await apiFetch(request, path);
  if ([401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new ApiError(`La API respondiÃ³ ${res.status} en ${path}`, res.status);
  const data = (await res.json().catch(() => null)) as PortalCourseDetail | null;
  if (!data || !Array.isArray(data.modules)) throw new ApiError(`Respuesta no vÃ¡lida en ${path}`, 502);
  const lessons = data.modules.flatMap((module) => module.lessons ?? []);
  const fallbackCount = lessons.length;
  const fallbackMinutes = lessons.reduce((sum, lesson) => sum + count(lesson.durationMinutes), 0);
  return {
    ...data,
    files: data.files ?? [],
    cover: data.cover ?? null,
    lessonCount: typeof data.lessonCount === 'number' ? count(data.lessonCount) : fallbackCount,
    totalMinutes: typeof data.totalMinutes === 'number' ? count(data.totalMinutes) : fallbackMinutes,
  };
};

// Embed JSON inside <script type="application/json">: "<" is escaped so "</script>" cannot appear.
export const safeJson = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));
