import type { DatabaseSync } from 'node:sqlite';
import type { User } from './auth.ts';

export type CourseData = { title: string; summary: string; level: string; published: boolean };
export type Course = CourseData & { slug: string };
export type Lesson = { id: number; course_slug: string; position: number; title: string; body: string; video_url: string | null };
export type FileRow = {
  id: string;
  course_slug: string;
  lesson_id: number | null;
  kind: 'cover' | 'resource';
  original_name: string;
  mime: string;
  size: number;
  stored_name: string;
};
export type EnrollmentStatus = 'pending' | 'active';

const LEVELS = ['inicial', 'intermedio', 'avanzado'];
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export const slugify = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export const parseCourse = (input: unknown): (CourseData & { slug: string }) | null => {
  const data = (input ?? {}) as Record<string, unknown>;
  const title = clean(data.title, 120);
  const summary = clean(data.summary, 600);
  const level = LEVELS.includes(String(data.level)) ? String(data.level) : 'inicial';
  const slug = slugify(clean(data.slug, 60) || title);
  if (title.length < 3 || !slug) return null;
  return { slug, title, summary, level, published: data.published === true || data.published === 'on' };
};

// Only http(s) video links: never javascript: or data: URLs in the lesson viewer.
export const safeVideoUrl = (value: unknown): string | null => {
  const text = clean(value, 300);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

export const parseLesson = (input: unknown) => {
  const data = (input ?? {}) as Record<string, unknown>;
  const title = clean(data.title, 140);
  if (title.length < 2) return null;
  return { title, body: clean(data.body, 8000), video_url: safeVideoUrl(data.video_url) };
};

// ---- courses ----------------------------------------------------------------

const toCourse = (row: { slug: string; data: string }): Course => ({ slug: row.slug, ...(JSON.parse(row.data) as CourseData) });

export const saveCourse = (db: DatabaseSync, course: Course) => {
  const { slug, ...data } = course;
  db.prepare(
    `INSERT INTO courses (slug, data) VALUES (?, ?)
     ON CONFLICT(slug) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`,
  ).run(slug, JSON.stringify(data));
};

export const getCourse = (db: DatabaseSync, slug: string): Course | null => {
  const row = db.prepare('SELECT slug, data FROM courses WHERE slug = ?').get(slug) as { slug: string; data: string } | undefined;
  return row ? toCourse(row) : null;
};

export const listCourses = (db: DatabaseSync, publishedOnly: boolean): Course[] => {
  const rows = db.prepare('SELECT slug, data FROM courses ORDER BY created_at DESC, slug').all() as { slug: string; data: string }[];
  const courses = rows.map(toCourse);
  return publishedOnly ? courses.filter((course) => course.published) : courses;
};

export const deleteCourse = (db: DatabaseSync, slug: string) => db.prepare('DELETE FROM courses WHERE slug = ?').run(slug);

// ---- lessons ----------------------------------------------------------------

export const listLessons = (db: DatabaseSync, slug: string): Lesson[] =>
  db.prepare('SELECT * FROM lessons WHERE course_slug = ? ORDER BY position, id').all(slug) as Lesson[];

export const addLesson = (db: DatabaseSync, slug: string, lesson: { title: string; body: string; video_url: string | null }) => {
  const next = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM lessons WHERE course_slug = ?').get(slug) as { n: number };
  const result = db
    .prepare('INSERT INTO lessons (course_slug, position, title, body, video_url) VALUES (?, ?, ?, ?, ?)')
    .run(slug, next.n, lesson.title, lesson.body, lesson.video_url);
  return Number(result.lastInsertRowid);
};

export const updateLesson = (
  db: DatabaseSync,
  slug: string,
  id: number,
  lesson: { title: string; body: string; video_url: string | null },
) =>
  db
    .prepare('UPDATE lessons SET title = ?, body = ?, video_url = ? WHERE course_slug = ? AND id = ?')
    .run(lesson.title, lesson.body, lesson.video_url, slug, id);

// Swaps the lesson with its neighbour; at either end it does nothing.
export const moveLesson = (db: DatabaseSync, slug: string, id: number, direction: 'up' | 'down'): boolean => {
  const lessons = listLessons(db, slug);
  const index = lessons.findIndex((lesson) => lesson.id === id);
  const other = lessons[direction === 'up' ? index - 1 : index + 1];
  if (index < 0 || !other) return false;
  const current = lessons[index];
  db.exec('BEGIN');
  try {
    // position is not UNIQUE, so a plain swap is safe.
    db.prepare('UPDATE lessons SET position = ? WHERE id = ?').run(other.position, current.id);
    db.prepare('UPDATE lessons SET position = ? WHERE id = ?').run(current.position, other.id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
};

export const deleteLesson = (db: DatabaseSync, slug: string, id: number) =>
  db.prepare('DELETE FROM lessons WHERE course_slug = ? AND id = ?').run(slug, id);

// ---- enrollments ------------------------------------------------------------

export const requestAccess = (db: DatabaseSync, userId: number, slug: string): EnrollmentStatus | null => {
  const course = getCourse(db, slug);
  if (!course || !course.published) return null;
  db.prepare("INSERT OR IGNORE INTO enrollments (user_id, course_slug, status) VALUES (?, ?, 'pending')").run(userId, slug);
  return enrollmentStatus(db, userId, slug);
};

export const enrollmentStatus = (db: DatabaseSync, userId: number, slug: string): EnrollmentStatus | null => {
  const row = db.prepare('SELECT status FROM enrollments WHERE user_id = ? AND course_slug = ?').get(userId, slug) as
    | { status: EnrollmentStatus }
    | undefined;
  return row?.status ?? null;
};

export const setEnrollment = (db: DatabaseSync, userId: number, slug: string, status: EnrollmentStatus | 'none') => {
  if (!getCourse(db, slug)) return false;
  if (status === 'none') {
    db.prepare('DELETE FROM enrollments WHERE user_id = ? AND course_slug = ?').run(userId, slug);
  } else {
    db.prepare(
      `INSERT INTO enrollments (user_id, course_slug, status) VALUES (?, ?, ?)
       ON CONFLICT(user_id, course_slug) DO UPDATE SET status = excluded.status`,
    ).run(userId, slug, status);
  }
  return true;
};

export const listEnrollments = (db: DatabaseSync, slug?: string) =>
  db
    .prepare(
      `SELECT e.user_id, e.course_slug, e.status, u.name, u.email FROM enrollments e
       JOIN users u ON u.id = e.user_id ${slug ? 'WHERE e.course_slug = ?' : ''}
       ORDER BY e.status = 'pending' DESC, e.created_at DESC`,
    )
    .all(...(slug ? [slug] : [])) as { user_id: number; course_slug: string; status: EnrollmentStatus; name: string; email: string }[];

export const listUserEnrollments = (db: DatabaseSync, userId: number) =>
  db.prepare('SELECT course_slug, status FROM enrollments WHERE user_id = ?').all(userId) as {
    course_slug: string;
    status: EnrollmentStatus;
  }[];

// Admins see everything; students only the content of courses where their access is active.
export const canAccessContent = (db: DatabaseSync, user: User | null, slug: string): boolean => {
  if (!user) return false;
  const course = getCourse(db, slug);
  if (!course) return false;
  if (user.role === 'admin') return true;
  return course.published && enrollmentStatus(db, user.id, slug) === 'active';
};

// ---- files ------------------------------------------------------------------

export const addFileRow = (db: DatabaseSync, file: FileRow) =>
  db
    .prepare(
      'INSERT INTO files (id, course_slug, lesson_id, kind, original_name, mime, size, stored_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(file.id, file.course_slug, file.lesson_id, file.kind, file.original_name, file.mime, file.size, file.stored_name);

export const getFileRow = (db: DatabaseSync, id: string) =>
  db.prepare('SELECT * FROM files WHERE id = ?').get(id) as FileRow | undefined;

export const listFiles = (db: DatabaseSync, slug: string) =>
  db.prepare('SELECT * FROM files WHERE course_slug = ? ORDER BY rowid').all(slug) as FileRow[];

export const deleteFileRow = (db: DatabaseSync, id: string) => db.prepare('DELETE FROM files WHERE id = ?').run(id);
