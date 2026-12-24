import type { APIRoute } from 'astro';
import { createRateLimiter } from '../../../util/chatGuard';
import { clientKey, isSameOrigin, jsonResponse } from '../../../util/apiGuard';
import { getDb } from '../../../server/db';
import {
  authenticate,
  clearCookie,
  createSession,
  createUser,
  destroySession,
  parseLogin,
  parseRegistration,
  sessionCookie,
} from '../../../server/auth';
import { isSecure, sessionToken } from '../../../server/session';

export const prerender = false;

const HOUR = 3_600_000;
const registerPerVisitor = createRateLimiter(5, HOUR);
const loginPerVisitor = createRateLimiter(15, 10 * 60_000);
const loginPerEmail = createRateLimiter(6, 10 * 60_000);
const overall = createRateLimiter(200, 10 * 60_000);

const withCookie = (payload: object, cookie: string, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie } });

export const POST: APIRoute = async ({ request, params }) => {
  if (!isSameOrigin(request)) return jsonResponse({ error: 'Origen no permitido.' }, 403);
  const db = getDb();
  const secure = isSecure(request);

  if (params.action === 'logout') {
    destroySession(db, sessionToken(request));
    // A plain form post from the portal: clear the cookie and go to the login page.
    return new Response(null, { status: 303, headers: { Location: '/acceso', 'Set-Cookie': clearCookie(secure) } });
  }

  if (!overall('all')) return jsonResponse({ error: 'Demasiados intentos. Prueba más tarde.' }, 429);
  const body = await request.json().catch(() => null);

  if (params.action === 'register') {
    if (!registerPerVisitor(clientKey(request))) {
      return jsonResponse({ error: 'Demasiados registros desde tu conexión. Prueba más tarde.' }, 429);
    }
    const credentials = parseRegistration(body);
    if (!credentials) {
      return jsonResponse({ error: 'Revisa los datos: nombre, correo válido y una contraseña de al menos 10 caracteres.' }, 400);
    }
    const user = await createUser(db, credentials);
    if (!user) return jsonResponse({ error: 'Ya existe una cuenta con ese correo.' }, 409);
    return withCookie({ ok: true, role: user.role }, sessionCookie(createSession(db, user.id), secure), 201);
  }

  if (params.action === 'login') {
    const login = parseLogin(body);
    if (!login) return jsonResponse({ error: 'Correo o contraseña incorrectos.' }, 401);
    if (!loginPerVisitor(clientKey(request)) || !loginPerEmail(login.email)) {
      return jsonResponse({ error: 'Demasiados intentos. Prueba en unos minutos.' }, 429);
    }
    const user = await authenticate(db, login.email, login.password);
    if (!user) return jsonResponse({ error: 'Correo o contraseña incorrectos.' }, 401);
    return withCookie({ ok: true, role: user.role }, sessionCookie(createSession(db, user.id), secure));
  }

  return jsonResponse({ error: 'No encontrado.' }, 404);
};
