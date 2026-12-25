import { ApiError, apiFetch, currentUser, type User } from './api.ts';
import { redirect } from './constants.ts';

// Server-side data helpers for the admin pages. Shapes are the API's camelCase JSON, untouched.

export type Progress = { completed: number; total: number; percent: number };
export type CoursePrice = { amount: number; currency: string };
export type Course = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  level: string;
  published: boolean;
  area: 'automatizacion' | 'backend' | 'frontend';
  outcome: string;
  audience: string;
  requirements: string[];
  price: CoursePrice | null;
};
export type AdminCourse = Course & { modules: number; lessons: number; students: number; pending: number };
export type Lesson = {
  id: number;
  moduleId: number;
  position: number;
  title: string;
  body: string;
  videoUrl: string | null;
  youtubeId: string | null;
  durationMinutes: number | null;
};
export type Module = { id: number; position: number; title: string; lessons: Lesson[] };
export type FileItem = {
  id: string;
  kind: 'cover' | 'resource';
  lessonId: number | null;
  originalName: string;
  mime: string;
  size: number;
};
export type EnrollmentStatus = 'active' | 'pending';
export type AdminEnrollment = {
  userId: number;
  name: string;
  email: string;
  status: EnrollmentStatus;
  createdAt: string;
  progress: Progress;
  lastActiveAt: string | null;
};
export type CourseDetail = { course: Course; modules: Module[]; files: FileItem[]; enrollments: AdminEnrollment[] };
export type PendingRow = { userId: number; courseSlug: string; status: string; name: string; email: string };
export type Stats = {
  courses: number;
  publishedCourses: number;
  students: number;
  activeEnrollments: number;
  pendingRequests: number;
  lessons: number;
  recent: { userName: string; email: string; courseSlug: string; courseTitle: string; status: string; createdAt: string }[];
  topCourses: { slug: string; title: string; students: number; averageProgress: number }[];
};
export type StudentRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  enrollments: number;
  activeEnrollments: number;
  lastActiveAt: string | null;
};

export { ApiError, currentUser };
export type { User };

const getJson = async <T>(request: Request, path: string): Promise<{ status: number; data: T | null }> => {
  const res = await apiFetch(request, path);
  const data = res.ok ? ((await res.json().catch(() => null)) as T | null) : null;
  return { status: res.status, data };
};

const need = <T>(result: { status: number; data: T | null }, path: string): T => {
  if (result.data === null) throw new ApiError(`La API respondió ${result.status} en ${path}`, result.status);
  return result.data;
};

export const getStats = async (request: Request): Promise<Stats> =>
  need(await getJson<Stats>(request, '/api/admin/stats'), '/api/admin/stats');

export const listCourses = async (request: Request): Promise<AdminCourse[]> =>
  need(await getJson<AdminCourse[]>(request, '/api/admin/courses'), '/api/admin/courses');

export const listPendingEnrollments = async (request: Request): Promise<PendingRow[]> =>
  need(await getJson<PendingRow[]>(request, '/api/admin/enrollments'), '/api/admin/enrollments').filter(
    (row) => row.status === 'pending',
  );

// null when the course does not exist.
export const getCourseDetail = async (request: Request, slug: string): Promise<CourseDetail | null> => {
  const path = `/api/admin/courses/${encodeURIComponent(slug)}`;
  const result = await getJson<CourseDetail>(request, path);
  if (result.status === 404) return null;
  return need(result, path);
};

export const listStudents = async (request: Request, search = ''): Promise<StudentRow[]> => {
  const term = search.trim();
  const path = `/api/admin/students${term ? `?search=${encodeURIComponent(term)}` : ''}`;
  return need(await getJson<StudentRow[]>(request, path), path);
};

// Gate every admin page: anonymous -> /acceso, signed in but not admin -> 403.
export const requireAdmin = async (request: Request): Promise<{ user: User } | { response: Response }> => {
  const user = await currentUser(request);
  if (!user) return { response: redirect('/acceso') };
  if (user.role !== 'admin') return { response: new Response('Prohibido', { status: 403 }) };
  return { user };
};

// Turns an API refusal while loading a page into the right response (null = not one we can map).
export const failureResponse = (error: unknown): Response | null => {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 401) return redirect('/acceso');
  if (error.status === 403) return new Response('Prohibido', { status: 403 });
  if (error.status === 404) return new Response('No encontrado', { status: 404 });
  return null;
};

// JSON that is safe inside <script type="application/json"> (no "</script>", no line separators).
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);
export const safeJson = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replaceAll(LS, '\\u2028')
    .replaceAll(PS, '\\u2029');
