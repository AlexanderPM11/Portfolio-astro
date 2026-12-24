import type { APIRoute } from 'astro';
import { isSameOrigin } from '../../../util/apiGuard';
import { getDb } from '../../../server/db';
import { requestAccess } from '../../../server/repo';
import { currentUser, redirect } from '../../../server/session';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!isSameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const user = currentUser(request);
  if (!user) return redirect('/acceso');
  const form = await request.formData().catch(() => null);
  const slug = String(form?.get('slug') ?? '');
  const status = requestAccess(getDb(), user.id, slug);
  return redirect(status === 'active' ? `/portal/${slug}` : `/portal?solicitud=${status ? 'ok' : 'error'}`);
};
