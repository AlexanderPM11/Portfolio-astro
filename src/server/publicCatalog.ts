import { apiFetch } from './api.ts';
import type { Course, CourseArea, CourseLevel } from '../util/courses.ts';

// Public catalog served by the ASP.NET API: courses published from the admin panel.
// Never throws: when the API is down the callers simply fall back to the static courses.

export type CatalogCourse = Course & { source: 'portal' | 'static' };

const TIMEOUT_MS = 4_000;
const AREAS: readonly string[] = ['automatizacion', 'backend', 'frontend'];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const level = (value: unknown): CourseLevel | null => {
  if (value === 'inicial') return 'basico';
  return value === 'basico' || value === 'intermedio' || value === 'avanzado' ? value : null;
};

// Maps one PublicCourse to the shape the static courses use. Returns null for malformed items.
export const mapPublicCourse = (raw: unknown): CatalogCourse | null => {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const slug = text(item.slug);
  const title = text(item.title);
  const area = text(item.area);
  const courseLevel = level(item.level);
  if (!slug || !title || !AREAS.includes(area) || !courseLevel) return null;

  const summary = text(item.summary);
  const price = item.price as { amount?: unknown; currency?: unknown } | null | undefined;
  const coverUrl = text(item.coverUrl);
  const audience = text(item.audience);
  const duration = text(item.duration);

  const syllabus = list(item.syllabus).flatMap((module) => {
    const m = module as { title?: unknown; topics?: unknown } | null;
    const moduleTitle = text(m?.title);
    if (!moduleTitle) return [];
    const topics = list(m?.topics).map(text).filter(Boolean);
    return [topics.length > 0 ? { title: moduleTitle, topics } : { title: moduleTitle }];
  });

  return {
    slug,
    source: 'portal',
    data: {
      title,
      summary,
      area: area as CourseArea,
      level: courseLevel,
      mode: 'autoguiado',
      outcome: text(item.outcome) || summary,
      ...(audience ? { audience } : {}),
      requirements: list(item.requirements).map(text).filter(Boolean),
      syllabus,
      status: 'published',
      availability: 'available',
      ...(coverUrl.startsWith('/') ? { cover: { src: coverUrl, alt: `Portada de ${title}` } } : {}),
      ...(duration ? { duration } : {}),
      ...(price && typeof price.amount === 'number' && price.amount > 0 && typeof price.currency === 'string'
        ? { price: { amount: price.amount, currency: price.currency } }
        : {}),
    },
  };
};

export const fetchPublicCourses = async (request: Request): Promise<CatalogCourse[]> => {
  try {
    const res = await apiFetch(request, '/api/public/courses', { timeoutMs: TIMEOUT_MS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    return list(body)
      .map(mapPublicCourse)
      .filter((course): course is CatalogCourse => course !== null);
  } catch (error) {
    console.warn('Catálogo público: no se pudieron cargar los cursos del portal:', (error as Error).message);
    return [];
  }
};

export const fetchPublicCourse = async (request: Request, slug: string): Promise<CatalogCourse | null> => {
  try {
    const res = await apiFetch(request, `/api/public/courses/${encodeURIComponent(slug)}`, { timeoutMs: TIMEOUT_MS });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return mapPublicCourse(await res.json());
  } catch (error) {
    console.warn('Catálogo público: no se pudo cargar el curso del portal:', (error as Error).message);
    return null;
  }
};
