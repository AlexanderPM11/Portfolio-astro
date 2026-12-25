import type { InquiryContext } from './inquiry.ts';

// Pure helpers over course data. The schema lives in src/content.config.ts.
export type CourseArea = 'automatizacion' | 'backend' | 'frontend';
export type CourseLevel = 'basico' | 'intermedio' | 'avanzado';
export type CourseMode = 'en-vivo' | 'autoguiado' | 'mixto';
export type CourseAvailability = 'available' | 'upcoming' | 'closed';

export type CourseData = {
  title: string;
  summary: string;
  area: CourseArea;
  level: CourseLevel;
  mode: CourseMode;
  outcome: string;
  audience?: string;
  requirements: string[];
  syllabus: { title: string; topics?: string[] }[];
  status: 'draft' | 'published';
  availability?: CourseAvailability;
  cover?: { src: string; alt: string };
  duration?: string;
  price?: { amount: number; currency: string };
  nextDate?: string;
  sampleVideo?: string;
  courseUrl?: string;
  // Blog categories (slugs) this course is explicitly related to.
  blogTopics?: string[];
};

export type Course = { slug: string; data: CourseData };

export const areaLabels: Record<CourseArea, string> = {
  automatizacion: 'Automatización e IA',
  backend: 'Backend',
  frontend: 'Frontend y móvil',
};
export const levelLabels: Record<CourseLevel, string> = {
  basico: 'Básico',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
};
export const modeLabels: Record<CourseMode, string> = {
  'en-vivo': 'En vivo',
  autoguiado: 'A tu ritmo',
  mixto: 'Mixto',
};
export const availabilityLabels: Record<CourseAvailability, string> = {
  available: 'Disponible',
  upcoming: 'Próximamente',
  closed: 'Cerrado',
};

export const isPublished = (course: Course): boolean =>
  course.data.status === 'published' && course.data.availability !== undefined;

export const publishedCourses = (courses: Course[]): Course[] => courses.filter(isPublished);

// Only https links are offered as outside destinations.
export const safeExternalUrl = (value: string | undefined): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

export const formatPrice = (price: CourseData['price']): string | null => {
  if (!price || !(price.amount > 0)) return null;
  try {
    return new Intl.NumberFormat('es', { style: 'currency', currency: price.currency }).format(
      price.amount,
    );
  } catch {
    return `${price.amount} ${price.currency}`;
  }
};

export const formatDate = (iso: string | undefined): string | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

// What to write about, and which button to show, depends on availability.
export const inquiryContextForCourse = (course: Course): InquiryContext => {
  const { title, availability } = course.data;
  if (availability === 'upcoming') return { kind: 'proxima-edicion', title };
  if (availability === 'closed') return { kind: 'curso-cerrado', title };
  return { kind: 'curso', title };
};

export const inquiryLabelFor = (availability: CourseAvailability | undefined): string => {
  if (availability === 'upcoming') return 'Consultar próxima edición';
  if (availability === 'closed') return 'Preguntar por alternativas';
  return 'Preguntar por este curso';
};

// Returns the value only when it is one of the allowed ones.
export const parseOption = <T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
): T | null => (value && (allowed as readonly string[]).includes(value) ? (value as T) : null);

export const filterCourses = (
  courses: Course[],
  filter: { area?: CourseArea | null; level?: CourseLevel | null },
): Course[] =>
  courses.filter(
    (course) =>
      (!filter.area || course.data.area === filter.area) &&
      (!filter.level || course.data.level === filter.level),
  );

// Filters only make sense when there is real variety to choose from.
export const filterOptions = (courses: Course[]) => {
  const areas = [...new Set(courses.map((c) => c.data.area))];
  const levels = [...new Set(courses.map((c) => c.data.level))];
  return { areas, levels, show: areas.length > 1 || levels.length > 1 };
};

const availabilityOrder = { available: 0, upcoming: 1, closed: 2 } as const;

// Static courses win on a slug collision; available courses first, otherwise the given order is kept
// (static in file order, then portal courses newest first as the API returns them).
export const mergeCatalog = <T extends Course>(statics: T[], extra: T[]): T[] => {
  const seen = new Set(statics.map((course) => course.slug));
  const merged = [...statics, ...extra.filter((course) => !seen.has(course.slug))];
  return merged
    .map((course, index) => ({ course, index }))
    .sort(
      (a, b) =>
        availabilityOrder[a.course.data.availability ?? 'closed'] -
          availabilityOrder[b.course.data.availability ?? 'closed'] || a.index - b.index,
    )
    .map(({ course }) => course);
};

export const coursesForArea = (courses: Course[], area: string): Course[] =>
  courses.filter((course) => course.data.area === area);

const topicKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// A course is related to a blog post only when it lists one of the post's categories explicitly
// (compared without case or accents). Nothing is inferred from the post's text.
export const relatedCourses = (courses: Course[], postCategories: string[]): Course[] => {
  const keys = postCategories.map(topicKey);
  return courses.filter((course) =>
    (course.data.blogTopics ?? []).some((topic) => keys.includes(topicKey(topic))),
  );
};
