import { getDb } from './db.ts';
import { SESSION_COOKIE, getSessionUser, type User } from './auth.ts';

export const readCookie = (header: string | null, name: string): string | undefined => {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
};

export const sessionToken = (request: Request) => readCookie(request.headers.get('cookie'), SESSION_COOKIE);

export const currentUser = (request: Request): User | null => getSessionUser(getDb(), sessionToken(request));

// Behind the Nginx proxy the request URL is http: use the forwarded protocol.
export const isSecure = (request: Request) =>
  (request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '')) === 'https';

export const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: location, ...headers } });
