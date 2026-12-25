import { isSameOrigin } from '../util/apiGuard.ts';
import { apiFetch } from './api.ts';
import { MAX_AVATAR_BYTES, MAX_UPLOAD_BYTES } from './constants.ts';
import { copySetCookies } from './proxy.ts';

// Thin adapters for the HTML forms: they read the form exactly like the old server code did, call the REST
// API and turn its status codes into the same 303 redirects as before.

const LEVELS = ['inicial', 'intermedio', 'avanzado'];
const UPLOAD_TIMEOUT_MS = 60_000;

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Only http(s) video links: never javascript: or data: URLs in the lesson viewer.
export const safeVideoUrl = (value: unknown): string | null => {
  const text = clean(value, 300);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

const parseLesson = (form: FormData) => {
  const title = clean(form.get('title'), 140);
  if (title.length < 2) return null;
  return { title, body: clean(form.get('body'), 8000), videoUrl: safeVideoUrl(form.get('video_url')) };
};

// 303 to a page, carrying over any Set-Cookie the API sent.
export const redirectWith = (location: string, ...from: Response[]) => {
  const headers = new Headers({ Location: location });
  from.forEach((res) => copySetCookies(res, headers));
  return new Response(null, { status: 303, headers });
};

const forbidden = () => new Response('Origen no permitido', { status: 403 });
const unavailable = (error: unknown) => {
  console.error('BFF: la API no respondió:', (error as Error).message);
  return new Response('Servicio no disponible', { status: 502 });
};

// 401 → login page, 403 → forbidden (same as the old role checks).
const denied = (res: Response): Response | null => {
  if (res.status === 401) return redirectWith('/acceso', res);
  if (res.status === 403) return new Response('Prohibido', { status: 403 });
  return null;
};

const json = (method: string, body?: unknown): RequestInit =>
  body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } };

// ---- admin ------------------------------------------------------------------

export const ADMIN_ACTIONS = new Set([
  'course-save',
  'course-delete',
  'lesson-add',
  'lesson-update',
  'lesson-move',
  'lesson-delete',
  'upload',
  'file-delete',
  'enroll',
]);

export const adminAction = async (request: Request, action: string | undefined): Promise<Response> => {
  if (!isSameOrigin(request)) return forbidden();
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 1_000_000) return new Response('Archivo demasiado grande', { status: 413 });
  const form = await request.formData().catch(() => null);
  if (!form) return new Response('Solicitud no válida', { status: 400 });
  try {
    return await runAdmin(request, action, form);
  } catch (error) {
    return unavailable(error);
  }
};

const runAdmin = async (request: Request, action: string | undefined, form: FormData): Promise<Response> => {
  const slug = String(form.get('slug') ?? '');
  const course = `/api/admin/courses/${encodeURIComponent(slug)}`;
  const back = (query = '', ...from: Response[]) => redirectWith(`/admin/${slug}${query}`, ...from);
  const call = (path: string, init: ApiRequestInit) => apiFetch(request, path, init);

  switch (action) {
    case 'course-save': {
      const title = clean(form.get('title'), 120);
      if (title.length < 3) return redirectWith('/admin?error=datos');
      const level = LEVELS.includes(String(form.get('level'))) ? String(form.get('level')) : 'inicial';
      const data = { title, summary: clean(form.get('summary'), 600), level, published: form.get('published') === 'on' };
      if (!slug) {
        // Creating (no slug sent): a title that already exists must never overwrite the course.
        const res = await call('/api/admin/courses', json('POST', data));
        const stop = denied(res);
        if (stop) return stop;
        if (res.status !== 201) return redirectWith('/admin?error=datos', res);
        const created = (await res.json().catch(() => null)) as { slug?: string } | null;
        if (!created?.slug) return redirectWith('/admin?error=datos', res);
        return redirectWith(`/admin/${created.slug}?guardado=1`, res);
      }
      const res = await call(course, json('PUT', data));
      const stop = denied(res);
      if (stop) return stop;
      if (!res.ok) return redirectWith('/admin?error=datos', res);
      return redirectWith(`/admin/${slug}?guardado=1`, res);
    }
    case 'course-delete': {
      const res = await call(course, json('DELETE'));
      return denied(res) ?? redirectWith('/admin', res);
    }
    case 'lesson-add': {
      const lesson = parseLesson(form);
      if (!slug || !lesson) return back('?error=leccion');
      const res = await call(`${course}/lessons`, json('POST', lesson));
      return denied(res) ?? (res.ok ? back('?guardado=1', res) : back('?error=leccion', res));
    }
    case 'lesson-update': {
      const lesson = parseLesson(form);
      const lessonId = Number(form.get('lesson_id'));
      if (!lesson || !lessonId) return back('?error=leccion');
      const res = await call(`${course}/lessons/${lessonId}`, json('PUT', lesson));
      return denied(res) ?? (res.ok ? back('?guardado=1', res) : back('?error=leccion', res));
    }
    case 'lesson-move': {
      const lessonId = Number(form.get('lesson_id'));
      const direction = form.get('direction') === 'up' ? 'up' : 'down';
      const res = await call(`${course}/lessons/${lessonId}/move`, json('POST', { direction }));
      return denied(res) ?? back('', res);
    }
    case 'lesson-delete': {
      const res = await call(`${course}/lessons/${Number(form.get('lesson_id'))}`, json('DELETE'));
      return denied(res) ?? back('', res);
    }
    case 'upload': {
      const file = form.get('file');
      const kind = form.get('kind') === 'cover' ? 'cover' : 'resource';
      if (!slug || !(file instanceof File)) return back('?error=archivo');
      const body = new FormData();
      body.append('file', file, file.name);
      body.append('kind', kind);
      const lessonId = Number(form.get('lesson_id')) || null;
      if (lessonId) body.append('lessonId', String(lessonId));
      const res = await call(`${course}/files`, { method: 'POST', body, timeoutMs: UPLOAD_TIMEOUT_MS });
      return denied(res) ?? (res.ok ? back('?guardado=1', res) : back('?error=archivo', res));
    }
    case 'file-delete': {
      const fileId = String(form.get('file_id') ?? '');
      if (!fileId) return back();
      const res = await call(`${course}/files/${encodeURIComponent(fileId)}`, json('DELETE'));
      return denied(res) ?? back('', res);
    }
    case 'enroll': {
      const status = String(form.get('status'));
      if (status !== 'active' && status !== 'pending' && status !== 'none') return back('?error=acceso');
      const userId = Number(form.get('user_id')) || null;
      const email = clean(form.get('email'), 254).toLowerCase();
      const payload = userId ? { userId, status } : { email, status };
      const res = await call(`${course}/enrollments`, json('PUT', payload));
      return denied(res) ?? (res.ok ? back('?guardado=1', res) : back('?error=acceso', res));
    }
    default:
      return new Response('No encontrado', { status: 404 });
  }
};

type ApiRequestInit = Parameters<typeof apiFetch>[2];

// ---- portal request -----------------------------------------------------------

export const portalRequest = async (request: Request): Promise<Response> => {
  if (!isSameOrigin(request)) return forbidden();
  const form = await request.formData().catch(() => null);
  const slug = String(form?.get('slug') ?? '');
  try {
    const res = await apiFetch(request, `/api/portal/courses/${encodeURIComponent(slug)}/request`, { method: 'POST' });
    const stop = denied(res);
    if (stop) return stop;
    if (!res.ok) return redirectWith('/portal?solicitud=error', res);
    const body = (await res.json().catch(() => null)) as { status?: string } | null;
    return redirectWith(body?.status === 'active' ? `/portal/${slug}` : '/portal?solicitud=ok', res);
  } catch (error) {
    return unavailable(error);
  }
};

// ---- profile ----------------------------------------------------------------

export const PROFILE_ACTIONS = new Set(['name', 'avatar', 'avatar-remove']);

export const profileAction = async (request: Request, action: string | undefined): Promise<Response> => {
  if (!isSameOrigin(request)) return forbidden();
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_AVATAR_BYTES + 100_000) return redirectWith('/portal/perfil?error=imagen');
  const form = await request.formData().catch(() => null);
  if (!form) return redirectWith('/portal/perfil?error=datos');
  try {
    switch (action) {
      case 'name': {
        const name = clean(form.get('name'), 80);
        if (name.length < 2) return redirectWith('/portal/perfil?error=nombre');
        const res = await apiFetch(request, '/api/profile/name', json('PUT', { name }));
        return denied(res) ?? (res.ok ? redirectWith('/portal/perfil?guardado=1', res) : redirectWith('/portal/perfil?error=nombre', res));
      }
      case 'avatar': {
        const file = form.get('file');
        if (!(file instanceof File) || file.size === 0 || file.size > MAX_AVATAR_BYTES) return redirectWith('/portal/perfil?error=imagen');
        const body = new FormData();
        body.append('file', file, file.name);
        const res = await apiFetch(request, '/api/profile/avatar', { method: 'PUT', body, timeoutMs: UPLOAD_TIMEOUT_MS });
        return denied(res) ?? (res.ok ? redirectWith('/portal/perfil?guardado=1', res) : redirectWith('/portal/perfil?error=imagen', res));
      }
      case 'avatar-remove': {
        const res = await apiFetch(request, '/api/profile/avatar', json('DELETE'));
        return denied(res) ?? redirectWith('/portal/perfil?guardado=1', res);
      }
      default:
        return new Response('No encontrado', { status: 404 });
    }
  } catch (error) {
    return unavailable(error);
  }
};

// ---- logout ---------------------------------------------------------------

const CLEARED_SESSION = 'session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax';

// A plain form post from the portal: clear the cookie and go to the login page.
export const logout = async (request: Request): Promise<Response> => {
  if (!isSameOrigin(request)) return forbidden();
  try {
    const res = await apiFetch(request, '/api/auth/logout', { method: 'POST' });
    return redirectWith('/acceso', res);
  } catch (error) {
    console.error('BFF: no se pudo cerrar la sesión en la API:', (error as Error).message);
    return new Response(null, { status: 303, headers: { Location: '/acceso', 'Set-Cookie': CLEARED_SESSION } });
  }
};
