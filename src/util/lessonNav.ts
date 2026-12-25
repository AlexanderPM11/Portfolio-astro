// Pure helpers for the student course player (no DOM, no network).

export type Progress = { completed: number; total: number; percent: number };

export type PortalLesson = {
  id: number;
  moduleId: number;
  position: number;
  title: string;
  body: string;
  videoUrl: string | null;
  youtubeId: string | null;
  durationMinutes: number | null;
  completed: boolean;
};

export type PortalModule = { id: number; position: number; title: string; lessons: PortalLesson[] };

export type FlatLesson = PortalLesson & { moduleTitle: string; index: number };

export const flattenLessons = (modules: PortalModule[]): FlatLesson[] => {
  const flat: FlatLesson[] = [];
  for (const module of modules) {
    for (const lesson of module.lessons) {
      flat.push({ ...lesson, moduleId: module.id, moduleTitle: module.title, index: flat.length });
    }
  }
  return flat;
};

// Order: requested id (e.g. ?leccion=) -> last visited -> first not completed -> first lesson.
export const pickInitialLesson = (
  flat: FlatLesson[],
  requestedId: number | null | undefined,
  lastLessonId: number | null | undefined,
): FlatLesson | null => {
  if (flat.length === 0) return null;
  const byId = (id: number | null | undefined) => (id == null ? undefined : flat.find((lesson) => lesson.id === id));
  return byId(requestedId) ?? byId(lastLessonId) ?? flat.find((lesson) => !lesson.completed) ?? flat[0];
};

export const parseLessonId = (value: string | null | undefined): number | null => {
  if (!value || !/^\d{1,9}$/.test(value)) return null;
  return Number(value);
};

export const neighbors = (
  flat: FlatLesson[],
  id: number,
): { prev: FlatLesson | null; next: FlatLesson | null } => {
  const at = flat.findIndex((lesson) => lesson.id === id);
  if (at < 0) return { prev: null, next: null };
  return { prev: flat[at - 1] ?? null, next: flat[at + 1] ?? null };
};

export const computeProgress = (flat: { completed: boolean }[]): Progress => {
  const total = flat.length;
  const completed = flat.filter((lesson) => lesson.completed).length;
  return { completed, total, percent: total === 0 ? 0 : Math.floor((completed * 100) / total) };
};

export const moduleCounts = (modules: PortalModule[]): Record<number, { completed: number; total: number }> => {
  const counts: Record<number, { completed: number; total: number }> = {};
  for (const module of modules) {
    counts[module.id] = {
      total: module.lessons.length,
      completed: module.lessons.filter((lesson) => lesson.completed).length,
    };
  }
  return counts;
};

export const formatDuration = (minutes: number | null | undefined): string => {
  if (minutes == null || minutes <= 0) return '';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
};

export const isHttpUrl = (value: string | null | undefined): boolean => {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};
