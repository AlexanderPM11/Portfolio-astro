import type { APIRoute } from 'astro';
import { getDb } from '../../../server/db';
import { canAccessContent, getCourse, getFileRow } from '../../../server/repo';
import { ruleFor, readStored, safeName } from '../../../server/uploads';
import { currentUser } from '../../../server/session';

export const prerender = false;

const notFound = () => new Response('No encontrado', { status: 404 });

// Files are never served from a public folder: every request is checked against the session.
export const GET: APIRoute = ({ request, params }) => {
  const db = getDb();
  const user = currentUser(request);
  if (!user) return new Response('Inicia sesión', { status: 401 });

  const file = getFileRow(db, params.id ?? '');
  if (!file) return notFound();
  // A cover only needs a login and a published course; resources need active access.
  const allowed =
    file.kind === 'cover'
      ? user.role === 'admin' || getCourse(db, file.course_slug)?.published === true
      : canAccessContent(db, user, file.course_slug);
  if (!allowed) return notFound();

  const bytes = readStored(file.stored_name);
  const rule = ruleFor(file.mime);
  if (!bytes || !rule) return notFound();

  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': rule.mime,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `${rule.inline ? 'inline' : 'attachment'}; filename="${safeName(file.original_name)}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, no-store',
    },
  });
};
