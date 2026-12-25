import type { APIRoute } from 'astro';
import { isSameOrigin } from '../../../util/apiGuard';
import { getDb } from '../../../server/db';
import { findUserByEmail } from '../../../server/auth';
import {
  addFileRow,
  addLesson,
  deleteCourse,
  deleteFileRow,
  deleteLesson,
  getCourse,
  getFileRow,
  moveLesson,
  parseCourse,
  parseLesson,
  saveCourse,
  setEnrollment,
  updateLesson,
} from '../../../server/repo';
import { MAX_UPLOAD_BYTES, checkUpload, removeStored, safeName, storeFile } from '../../../server/uploads';
import { currentUser, redirect } from '../../../server/session';

export const prerender = false;

// Every admin action is a form POST: admin role, same origin, then a redirect back to the page.
export const POST: APIRoute = async ({ request, params }) => {
  if (!isSameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const user = currentUser(request);
  if (!user) return redirect('/acceso');
  if (user.role !== 'admin') return new Response('Prohibido', { status: 403 });

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 1_000_000) return new Response('Archivo demasiado grande', { status: 413 });
  const form = await request.formData().catch(() => null);
  if (!form) return new Response('Solicitud no válida', { status: 400 });

  const db = getDb();
  const slug = String(form.get('slug') ?? '');
  const back = (query = '') => redirect(`/admin/${slug}${query}`);

  switch (params.action) {
    case 'course-save': {
      const course = parseCourse({
        slug: form.get('slug'),
        title: form.get('title'),
        summary: form.get('summary'),
        level: form.get('level'),
        published: form.get('published'),
      });
      if (!course) return redirect('/admin?error=datos');
      // Creating (no slug sent) must never overwrite an existing course with the same title.
      if (!slug && getCourse(db, course.slug)) return redirect('/admin?error=datos');
      saveCourse(db, course);
      return redirect(`/admin/${course.slug}?guardado=1`);
    }
    case 'course-delete': {
      const course = getCourse(db, slug);
      if (course) {
        const rows = db.prepare('SELECT stored_name FROM files WHERE course_slug = ?').all(slug) as { stored_name: string }[];
        deleteCourse(db, slug);
        rows.forEach((row) => removeStored(row.stored_name));
      }
      return redirect('/admin');
    }
    case 'lesson-add': {
      const lesson = parseLesson({ title: form.get('title'), body: form.get('body'), video_url: form.get('video_url') });
      if (!getCourse(db, slug) || !lesson) return back('?error=leccion');
      addLesson(db, slug, lesson);
      return back('?guardado=1');
    }
    case 'lesson-update': {
      const lesson = parseLesson({ title: form.get('title'), body: form.get('body'), video_url: form.get('video_url') });
      const lessonId = Number(form.get('lesson_id'));
      if (!lesson || !lessonId) return back('?error=leccion');
      updateLesson(db, slug, lessonId, lesson);
      return back('?guardado=1');
    }
    case 'lesson-move': {
      moveLesson(db, slug, Number(form.get('lesson_id')), form.get('direction') === 'up' ? 'up' : 'down');
      return back();
    }
    case 'lesson-delete': {
      const lessonId = Number(form.get('lesson_id'));
      const files = db.prepare('SELECT stored_name FROM files WHERE lesson_id = ? AND course_slug = ?').all(lessonId, slug) as { stored_name: string }[];
      deleteLesson(db, slug, lessonId);
      files.forEach((row) => removeStored(row.stored_name));
      return back();
    }
    case 'upload': {
      const file = form.get('file');
      const kind = form.get('kind') === 'cover' ? 'cover' : 'resource';
      if (!getCourse(db, slug) || !(file instanceof File)) return back('?error=archivo');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = checkUpload(file.name, bytes, kind);
      if (!check) return back('?error=archivo');
      const lessonId = Number(form.get('lesson_id')) || null;
      if (lessonId && !db.prepare('SELECT 1 FROM lessons WHERE id = ? AND course_slug = ?').get(lessonId, slug)) return back('?error=archivo');

      if (kind === 'cover') {
        // One cover per course.
        const old = db.prepare("SELECT id, stored_name FROM files WHERE course_slug = ? AND kind = 'cover'").all(slug) as { id: string; stored_name: string }[];
        old.forEach((row) => {
          deleteFileRow(db, row.id);
          removeStored(row.stored_name);
        });
      }
      const stored = storeFile(bytes, check.ext);
      addFileRow(db, {
        id: stored.id,
        course_slug: slug,
        lesson_id: kind === 'resource' ? lessonId : null,
        kind,
        original_name: safeName(file.name),
        mime: check.mime,
        size: bytes.length,
        stored_name: stored.storedName,
      });
      return back('?guardado=1');
    }
    case 'file-delete': {
      const row = getFileRow(db, String(form.get('file_id') ?? ''));
      if (row && row.course_slug === slug) {
        deleteFileRow(db, row.id);
        removeStored(row.stored_name);
      }
      return back();
    }
    case 'enroll': {
      const status = String(form.get('status'));
      if (status !== 'active' && status !== 'pending' && status !== 'none') return back('?error=acceso');
      const id = Number(form.get('user_id')) || findUserByEmail(db, String(form.get('email') ?? '').trim().toLowerCase())?.id;
      if (!id || !setEnrollment(db, id, slug, status)) return back('?error=acceso');
      return back('?guardado=1');
    }
    default:
      return new Response('No encontrado', { status: 404 });
  }
};
