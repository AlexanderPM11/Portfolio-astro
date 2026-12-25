import type { AdminEnrollment, CourseDetail, FileItem, Module } from '../../server/admin.ts';
import { api } from './ui.ts';

// Shared client state of the course editor. Sections register a renderer and re-render on notify().

export type EditorState = CourseDetail & { slug: string };

export const state: EditorState = {
  slug: '',
  course: { slug: '', title: '', summary: '', description: '', level: 'inicial', published: false, area: 'backend', outcome: '', audience: '', requirements: [], price: null },
  modules: [],
  files: [],
  enrollments: [],
};

const renderers = new Set<() => void>();

export const onChange = (render: () => void) => {
  renderers.add(render);
  render();
};

export const notify = () => renderers.forEach((render) => render());

export const initState = (detail: CourseDetail) => {
  state.slug = detail.course.slug;
  replace(detail);
};

const replace = (detail: CourseDetail) => {
  state.course = detail.course;
  state.modules = detail.modules;
  state.files = detail.files;
  state.enrollments = detail.enrollments;
};

export const courseUrl = (suffix = '') => `/admin/courses/${encodeURIComponent(state.slug)}${suffix}`;

// Background saves (order) run one after another; reload waits for them so it never reads stale data.
let saveChain: Promise<void> = Promise.resolve();
export const enqueue = (task: () => Promise<void>): Promise<void> => (saveChain = saveChain.then(task, task));

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const uploadFile = async (file: File, kind: 'cover' | 'resource', lessonId?: number): Promise<void> => {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('El archivo supera los 25 MB.');
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  if (lessonId !== undefined) form.append('lessonId', String(lessonId));
  await api(courseUrl('/files'), { method: 'POST', body: form });
};

// Re-reads the whole course from the API (after a failed optimistic change or an upload).
export const reload = async (waitForSaves = true) => {
  if (waitForSaves) await saveChain.catch(() => undefined);
  replace(await api<CourseDetail>(courseUrl()));
  notify();
};

export const allLessons = () => state.modules.flatMap((module) => module.lessons);
export const findModule = (id: number): Module | undefined => state.modules.find((module) => module.id === id);
export const lessonFiles = (lessonId: number): FileItem[] => state.files.filter((file) => file.lessonId === lessonId && file.kind === 'resource');
export const courseFiles = (): FileItem[] => state.files.filter((file) => file.lessonId === null && file.kind === 'resource');
export const pendingCount = (): number => state.enrollments.filter((row: AdminEnrollment) => row.status === 'pending').length;
