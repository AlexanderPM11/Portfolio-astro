import type { APIRoute } from 'astro';
import { createRateLimiter } from '../../util/chatGuard';
import { buildInquiryMail, createSmtpTransport, parseInquiry, readSmtpConfig } from '../../util/mailer';
import { clientKey, isSameOrigin, jsonResponse } from '../../util/apiGuard';

export const prerender = false;

const TEN_MINUTES = 10 * 60_000;
const perVisitor = createRateLimiter(5, TEN_MINUTES);
// Ceiling for the whole site: the visitor header can be spoofed when no proxy sets it.
const overall = createRateLimiter(60, TEN_MINUTES);

export const POST: APIRoute = async ({ request }) => {
  if (!isSameOrigin(request)) return jsonResponse({ error: 'Origen no permitido.' }, 403);
  if (!perVisitor(clientKey(request)) || !overall('all')) {
    return jsonResponse({ error: 'Demasiadas consultas. Intenta de nuevo más tarde.' }, 429);
  }

  const inquiry = parseInquiry(await request.json().catch(() => null));
  if (!inquiry) return jsonResponse({ error: 'Los datos de la consulta no son válidos.' }, 400);

  const config = readSmtpConfig({ ...import.meta.env, ...process.env });
  if (!config) {
    console.error('Consulta: la configuración SMTP no está completa.');
    return jsonResponse({ error: 'El envío no está disponible en este momento.' }, 503);
  }

  try {
    await createSmtpTransport(config).sendMail(buildInquiryMail(config, inquiry));
    return jsonResponse({ ok: true });
  } catch (error) {
    // Only the error text: never the visitor's data or the credentials.
    console.error('Consulta: no se pudo enviar el correo:', (error as Error).message);
    return jsonResponse({ error: 'No se pudo enviar la consulta.' }, 502);
  }
};
