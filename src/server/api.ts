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
