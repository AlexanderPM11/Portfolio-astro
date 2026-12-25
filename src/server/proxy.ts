import { isSameOrigin, jsonResponse } from '../util/apiGuard.ts';
import { apiBase, forwardedHeaders } from './api.ts';

const PROXY_TIMEOUT_MS = 120_000; // the chat answer can take a while
const REQUEST_HEADERS = ['content-type', 'content-length', 'accept'];
const RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-disposition',
  'cache-control',
  'x-content-type-options',
  'content-security-policy',
];
const NO_BODY = new Set([101, 204, 205, 304]);

// Copies every Set-Cookie of an API response (they must not be merged into one header).
export const copySetCookies = (from: Response, to: Headers) => {
  for (const cookie of from.headers.getSetCookie()) to.append('set-cookie', cookie);
};

// Streams a browser request to the internal API and the answer back. Used for every /api/* route
// that has no dedicated form adapter.
export const proxyRequest = async (request: Request): Promise<Response> => {
  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  if (hasBody && !isSameOrigin(request)) return jsonResponse({ error: 'Origen no permitido.' }, 403);

  const url = new URL(request.url);
  const headers = new Headers({ 'accept-encoding': 'identity' });
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  forwardedHeaders(request).forEach((value, key) => headers.set(key, value));

  let upstream: Response;
  try {
    upstream = await fetch(`${apiBase()}${url.pathname}${url.search}`, {
      method,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      ...(hasBody && request.body ? { body: request.body, duplex: 'half' } : {}),
    } as RequestInit);
  } catch (error) {
    console.error('Proxy: la API no respondió:', (error as Error).message);
    return jsonResponse({ error: 'El servicio no está disponible. Inténtalo más tarde.' }, 502);
  }

  const out = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  copySetCookies(upstream, out);
  const body = NO_BODY.has(upstream.status) || method === 'HEAD' ? null : upstream.body;
  return new Response(body, { status: upstream.status, headers: out });
};
