import type { APIRoute } from 'astro';
import { createRateLimiter } from '../../util/chatGuard';
import { buildVisitMail, createSmtpTransport, parseVisit, readSmtpConfig } from '../../util/mailer';
import { clientKey, isSameOrigin, jsonResponse } from '../../util/apiGuard';

export const prerender = false;

const HOUR = 60 * 60_000;
const perVisitor = createRateLimiter(3, HOUR);
const overall = createRateLimiter(100, HOUR);

// Visit notice for the owner. Same SMTP account as the inquiries.
export const POST: APIRoute = async ({ request }) => {
  if (!isSameOrigin(request)) return jsonResponse({ error: 'Origen no permitido.' }, 403);
  if (!perVisitor(clientKey(request)) || !overall('all')) return jsonResponse({ error: 'Límite alcanzado.' }, 429);

  const visit = parseVisit(await request.json().catch(() => null));
  if (!visit) return jsonResponse({ error: 'Datos no válidos.' }, 400);

  const config = readSmtpConfig({ ...import.meta.env, ...process.env });
  if (!config) return jsonResponse({ error: 'El envío no está disponible.' }, 503);

  try {
    await createSmtpTransport(config).sendMail(buildVisitMail(config, visit));
    return jsonResponse({ ok: true });
  } catch (error) {
    console.error('Visita: no se pudo enviar el aviso:', (error as Error).message);
    return jsonResponse({ error: 'No se pudo enviar.' }, 502);
  }
};
