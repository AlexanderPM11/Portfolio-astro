import type { APIRoute } from 'astro';
import { isSameOrigin } from '../../../util/apiGuard';
import { getDb } from '../../../server/db';
import { getAvatarFile, parseDisplayName, setAvatarFile, setDisplayName } from '../../../server/auth';
import { checkUpload, readStored, removeStored, ruleFor, storeFile } from '../../../server/uploads';
import { currentUser, redirect } from '../../../server/session';

export const prerender = false;

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

// The profile picture of the signed-in user (nobody else's), never cached by shared caches.
export const GET: APIRoute = ({ request, params }) => {
  const user = currentUser(request);
  if (!user) return new Response('Inicia sesión', { status: 401 });
  if (params.action !== 'avatar') return new Response('No encontrado', { status: 404 });
  const stored = getAvatarFile(getDb(), user.id);
  const bytes = stored ? readStored(stored) : null;
  const rule = stored ? ruleFor(stored.endsWith('.png') ? 'image/png' : stored.endsWith('.webp') ? 'image/webp' : 'image/jpeg') : null;
  if (!bytes || !rule) return new Response('Sin imagen', { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': rule.mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    },
  });
};

export const POST: APIRoute = async ({ request, params }) => {
  if (!isSameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const user = currentUser(request);
  if (!user) return redirect('/acceso');
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_AVATAR_BYTES + 100_000) return redirect('/portal/perfil?error=imagen');
  const form = await request.formData().catch(() => null);
  if (!form) return redirect('/portal/perfil?error=datos');
  const db = getDb();

  switch (params.action) {
    case 'name': {
      const name = parseDisplayName(form.get('name'));
      if (!name) return redirect('/portal/perfil?error=nombre');
      setDisplayName(db, user.id, name);
      return redirect('/portal/perfil?guardado=1');
    }
    case 'avatar': {
      const file = form.get('file');
      if (!(file instanceof File)) return redirect('/portal/perfil?error=imagen');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = bytes.length <= MAX_AVATAR_BYTES ? checkUpload(file.name, bytes, 'cover') : null;
      if (!check) return redirect('/portal/perfil?error=imagen');
      const previous = getAvatarFile(db, user.id);
      const stored = storeFile(bytes, check.ext === 'jpeg' ? 'jpg' : check.ext);
      setAvatarFile(db, user.id, stored.storedName);
      if (previous) removeStored(previous);
      return redirect('/portal/perfil?guardado=1');
    }
    case 'avatar-remove': {
      const previous = getAvatarFile(db, user.id);
      setAvatarFile(db, user.id, null);
      if (previous) removeStored(previous);
      return redirect('/portal/perfil?guardado=1');
    }
    default:
      return new Response('No encontrado', { status: 404 });
  }
};
