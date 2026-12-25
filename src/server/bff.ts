import { isSameOrigin } from '../util/apiGuard.ts';
import { apiFetch } from './api.ts';
import { MAX_AVATAR_BYTES } from './constants.ts';
import { copySetCookies } from './proxy.ts';

// Thin adapters for the HTML forms: they read the form exactly like the old server code did, call the REST
// API and turn its status codes into the same 303 redirects as before.

const UPLOAD_TIMEOUT_MS = 60_000;

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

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
