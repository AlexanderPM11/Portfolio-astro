import { clientKey } from '../util/apiGuard.ts';

// Server-side HTTP client for the internal ASP.NET Core API (only reachable on the compose network).

export const API_TIMEOUT_MS = 10_000;

// Read at request time (not build time) so the same image works in every environment.
export const apiBase = (): string =>
  String(process.env.API_URL ?? import.meta.env?.API_URL ?? 'http://localhost:5080').replace(/\/+$/, '');

const firstValue = (value: string | null) => value?.split(',')[0].trim() ?? '';

// Headers the API needs from the browser request. Client-supplied X-Forwarded-* values are never copied
// as they are: every one is rebuilt from a sanitized value. Host and Origin are never forwarded.
export const forwardedHeaders = (request: Request): Headers => {
  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  const url = new URL(request.url);
  const proto = firstValue(request.headers.get('x-forwarded-proto')) || url.protocol.replace(':', '');
  headers.set('x-forwarded-proto', proto === 'https' ? 'https' : 'http');
  headers.set('x-forwarded-host', firstValue(request.headers.get('x-forwarded-host')) || request.headers.get('host') || url.host);
  headers.set('x-forwarded-for', clientKey(request));
  return headers;
};

export type ApiInit = Omit<RequestInit, 'signal'> & { timeoutMs?: number; signal?: AbortSignal };

export const apiFetch = (request: Request, path: string, init: ApiInit = {}): Promise<Response> => {
  const { timeoutMs = API_TIMEOUT_MS, headers: extra, signal, ...rest } = init;
  const headers = new Headers(extra);
  forwardedHeaders(request).forEach((value, key) => headers.set(key, value));
  return fetch(`${apiBase()}${path}`, {
    ...rest,
    headers,
    redirect: 'manual',
    signal: signal ?? AbortSignal.timeout(timeoutMs),
  } as RequestInit);
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// ---- shapes the pages use (snake_case, as the old SQLite repo returned them) ----------------------

export type User = { name: string; email: string; role: 'student' | 'admin'; avatar: boolean };
export type Course = { slug: string; title: string; summary: string; level: string; published: boolean };
export type Lesson = { id: number; position: number; title: string; body: string; video_url: string | null };
export type FileRow = {
  id: string;
  lesson_id: number | null;
  kind: 'cover' | 'resource';
  original_name: string;
  mime: string;
  size: number;
};
export type Enrollment = { user_id: number; course_slug: string; status: 'pending' | 'active'; name: string; email: string };
export type PortalCourse = Course & { access: 'pending' | 'active' | null; cover: { id: string } | null };

type RawLesson = { id: number; position: number; title: string; body: string; videoUrl: string | null };
type RawFile = { id: string; kind: 'cover' | 'resource'; lessonId: number | null; originalName: string; mime: string; size: number };
type RawEnrollment = { userId: number; courseSlug: string; status: 'pending' | 'active'; name: string; email: string };

export const toLesson = (l: RawLesson): Lesson => ({
  id: l.id,
  position: l.position,
  title: l.title,
  body: l.body ?? '',
  video_url: l.videoUrl ?? null,
});
export const toFile = (f: RawFile): FileRow => ({
  id: f.id,
  lesson_id: f.lessonId ?? null,
  kind: f.kind,
  original_name: f.originalName,
  mime: f.mime,
  size: f.size,
});
export const toEnrollment = (e: RawEnrollment): Enrollment => ({
  user_id: e.userId,
  course_slug: e.courseSlug,
  status: e.status,
  name: e.name,
  email: e.email,
});

const getJson = async <T>(request: Request, path: string): Promise<{ status: number; data: T | null }> => {
  const res = await apiFetch(request, path);
  const data = res.ok ? ((await res.json().catch(() => null)) as T | null) : null;
  return { status: res.status, data };
};

const need = <T>(result: { status: number; data: T | null }, path: string): T => {
  if (result.data === null) throw new ApiError(`La API respondió ${result.status} en ${path}`, result.status);
  return result.data;
};

// ---- helpers used by the pages --------------------------------------------------------------------

// Who is signed in (null for anonymous visitors or when the API cannot be reached).
export const currentUser = async (request: Request): Promise<User | null> => {
  if (!request.headers.get('cookie')) return null;
  try {
    const res = await apiFetch(request, '/api/auth/me');
    if (!res.ok) return null;
    const body = (await res.json()) as { user?: User | null };
    return body.user ?? null;
  } catch (error) {
    console.error('API: no se pudo consultar la sesión:', (error as Error).message);
    return null;
  }
};

export const listAdminCourses = async (request: Request): Promise<Course[]> =>
  need(await getJson<Course[]>(request, '/api/admin/courses'), '/api/admin/courses');

export const listAdminEnrollments = async (request: Request): Promise<Enrollment[]> =>
  need(await getJson<RawEnrollment[]>(request, '/api/admin/enrollments'), '/api/admin/enrollments').map(toEnrollment);

export const getAdminCourse = async (
  request: Request,
  slug: string,
): Promise<{ course: Course; lessons: Lesson[]; files: FileRow[]; enrollments: Enrollment[] } | null> => {
  const path = `/api/admin/courses/${encodeURIComponent(slug)}`;
  const result = await getJson<{ course: Course; lessons: RawLesson[]; files: RawFile[]; enrollments: RawEnrollment[] }>(request, path);
  if (result.status === 404) return null;
  const data = need(result, path);
  return {
    course: data.course,
    lessons: data.lessons.map(toLesson),
    files: data.files.map(toFile),
    enrollments: data.enrollments.map(toEnrollment),
  };
};

export const listPortalCourses = async (request: Request): Promise<PortalCourse[]> => {
  type Raw = Course & { access: 'pending' | 'active' | null; coverId: string | null };
  return need(await getJson<Raw[]>(request, '/api/portal/courses'), '/api/portal/courses').map(({ coverId, ...course }) => ({
    ...course,
    cover: coverId ? { id: coverId } : null,
  }));
};

export const getPortalCourse = async (
  request: Request,
  slug: string,
): Promise<{ course: Course; lessons: Lesson[]; files: FileRow[]; cover: FileRow | null } | null> => {
  const path = `/api/portal/courses/${encodeURIComponent(slug)}`;
  const result = await getJson<{ course: Course; lessons: RawLesson[]; files: RawFile[]; cover: RawFile | null }>(request, path);
  if (result.status === 404 || result.status === 401 || result.status === 403) return null;
  const data = need(result, path);
  return {
    course: data.course,
    lessons: data.lessons.map(toLesson),
    files: data.files.map(toFile),
    cover: data.cover ? toFile(data.cover) : null,
  };
};

export const isValidResetToken = async (request: Request, token: string): Promise<boolean> => {
  if (!token) return false;
  try {
    const res = await apiFetch(request, `/api/auth/reset/validate?token=${encodeURIComponent(token)}`);
    if (!res.ok) return false;
    return ((await res.json()) as { valid?: boolean }).valid === true;
  } catch (error) {
    console.error('API: no se pudo validar el enlace de recuperación:', (error as Error).message);
    return false;
  }
};
