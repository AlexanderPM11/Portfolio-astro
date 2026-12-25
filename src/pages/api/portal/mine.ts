import type { APIRoute } from 'astro';
import { getDb } from '../../../server/db';
import { getCourse, listUserEnrollments } from '../../../server/repo';
import { currentUser } from '../../../server/session';

export const prerender = false;

// Courses of the signed-in user with active access (for the "Mis cursos" tab on the home page).
export const GET: APIRoute = ({ request }) => {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  const user = currentUser(request);
  if (!user) return new Response(JSON.stringify({ auth: false, courses: [] }), { headers });
  // Guests get a normal 200 (no console error on every visit of the home page).
  const db = getDb();
  const courses = listUserEnrollments(db, user.id)
    .filter((row) => row.status === 'active')
    .map((row) => getCourse(db, row.course_slug))
    .filter((course): course is NonNullable<typeof course> => !!course && course.published)
    .map((course) => ({ slug: course.slug, title: course.title, summary: course.summary }));
  return new Response(JSON.stringify({ auth: true, courses }), { headers });
};
