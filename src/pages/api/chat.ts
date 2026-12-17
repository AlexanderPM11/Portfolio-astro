import type { APIRoute } from 'astro';
import { createRateLimiter, parseChatRequest } from '../../util/chatGuard';

export const prerender = false;

const MINUTE = 60_000;
const perVisitor = createRateLimiter(10, MINUTE);
// Cost ceiling: the visitor header can be spoofed when no proxy sets it.
const overall = createRateLimiter(60, MINUTE);

const json = (payload: object, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

export const POST: APIRoute = async ({ request }) => {
  try {
    const visitor =
      request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'unknown';

    if (!perVisitor(visitor) || !overall('all')) {
      return json({ error: 'Demasiados mensajes. Espera un minuto e inténtalo de nuevo.' }, 429);
    }

    const input = parseChatRequest(await request.json().catch(() => null));
    if (!input) {
      return json({ error: 'El mensaje está vacío, es demasiado largo o no es válido.' }, 400);
    }

    // Obtener URL del Webhook de n8n
    const n8nUrl = process.env.N8N_WEBHOOK_URL || import.meta.env.N8N_WEBHOOK_URL;

    if (!n8nUrl) {
      console.error('Error: N8N_WEBHOOK_URL no está configurada.');
      return json({ error: 'El chat no está disponible en este momento.' }, 500);
    }

    const response = await fetch(n8nUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(30_000)
    });

    if (!response.ok) {
      console.error('n8n Webhook Error:', response.status, await response.text());
      return json({ error: 'El asistente no respondió. Inténtalo de nuevo.' }, 502);
    }

    const data = await response.json();

    return json({ response: data.response || data.output || 'Sin respuesta.' });
  } catch (error) {
    console.error('Error en el endpoint de chat n8n:', error);
    return json({ error: 'Error interno del servidor.' }, 500);
  }
};
