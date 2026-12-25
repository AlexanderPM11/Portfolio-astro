import type { APIRoute } from 'astro';
import { createRateLimiter } from '../../../util/chatGuard';
import { clientKey, isSameOrigin, jsonResponse } from '../../../util/apiGuard';
import { buildResetMail, createSmtpTransport, readSmtpConfig } from '../../../util/mailer';
import { SITE_URL } from '../../../data/site';
import { getDb } from '../../../server/db';
import {
  RESET_MINUTES,
  authenticate,
  clearCookie,
  createResetToken,
  createSession,
  createUser,
  destroySession,
  findUserByEmail,
  getAvatarFile,
  parseLogin,
  parseRegistration,
  resetPassword,
  sessionCookie,
} from '../../../server/auth';
import { currentUser, isSecure, sessionToken } from '../../../server/session';

export const prerender = false;

const HOUR = 3_600_000;
const registerPerVisitor = createRateLimiter(5, HOUR);
const loginPerVisitor = createRateLimiter(15, 10 * 60_000);
const loginPerEmail = createRateLimiter(6, 10 * 60_000);
const forgotPerVisitor = createRateLimiter(5, HOUR);
const forgotPerEmail = createRateLimiter(3, HOUR);
const resetPerVisitor = createRateLimiter(10, HOUR);
const overall = createRateLimiter(200, 10 * 60_000);

const withCookie = (payload: object, cookie: string, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie } });

// Who is signed in: lets the static header show the profile circle. Never cached.
export const GET: APIRoute = ({ request, params }) => {
  if (params.action !== 'me') return jsonResponse({ error: 'No encontrado.' }, 404);
  const user = currentUser(request);
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (!user) return new Response(JSON.stringify({ user: null }), { headers });
  const avatar = !!getAvatarFile(getDb(), user.id);
  return new Response(JSON.stringify({ user: { name: user.name, email: user.email, role: user.role, avatar } }), { headers });
};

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

  if (params.action === 'forgot') {
    // The answer is always the same, so nobody can discover which emails have an account.
    const generic = jsonResponse({ ok: true });
    const login = parseLogin({ email: (body as { email?: unknown } | null)?.email, password: 'x' });
    if (!login) return generic;
    if (!forgotPerVisitor(clientKey(request)) || !forgotPerEmail(login.email)) {
      return jsonResponse({ error: 'Demasiadas solicitudes. Prueba en una hora.' }, 429);
    }
    const config = readSmtpConfig({ ...import.meta.env, ...process.env });
    // Checked before looking the account up so the answer is the same whether it exists or not.
    if (!config) {
      console.error('Recuperación: la configuración SMTP no está completa.');
      return jsonResponse({ error: 'El envío de correos no está disponible en este momento.' }, 503);
    }
    const user = findUserByEmail(db, login.email);
    if (!user) return generic;
    // The link host is fixed (never taken from request headers) so it cannot be hijacked.
    const link = `${SITE_URL}/restablecer?token=${createResetToken(db, user.id)}`;
    try {
      await createSmtpTransport(config).sendMail(buildResetMail(config, user.email, link, RESET_MINUTES));
    } catch (error) {
      console.error('Recuperación: no se pudo enviar el correo:', (error as Error).message);
      return jsonResponse({ error: 'No se pudo enviar el correo. Inténtalo más tarde.' }, 502);
    }
    return generic;
  }

  if (params.action === 'reset') {
    if (!resetPerVisitor(clientKey(request))) return jsonResponse({ error: 'Demasiados intentos. Prueba más tarde.' }, 429);
    const data = (body ?? {}) as { token?: unknown; password?: unknown };
    const ok = await resetPassword(db, data.token, data.password);
    if (!ok) {
      return jsonResponse(
        { error: 'El enlace no es válido o venció, o la contraseña tiene menos de 10 caracteres. Pide uno nuevo.' },
        400,
      );
    }
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: 'No encontrado.' }, 404);
};
