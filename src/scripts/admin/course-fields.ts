// Pure helpers for the public-catalog fields of a course (no DOM, no fetch): shared by the editor,
// the dashboard and the unit tests.

export type Area = 'automatizacion' | 'backend' | 'frontend';
export type Price = { amount: number; currency: string };

export const AREAS: { value: Area; label: string }[] = [
  { value: 'automatizacion', label: 'Automatización e IA' },
  { value: 'backend', label: 'Backend' },
  { value: 'frontend', label: 'Frontend y móvil' },
];

export const LEVELS: { value: string; label: string }[] = [
  { value: 'inicial', label: 'Inicial' },
  { value: 'intermedio', label: 'Intermedio' },
  { value: 'avanzado', label: 'Avanzado' },
];

export const LIMITS = { outcome: 300, audience: 300, requirements: 10, requirement: 120, summaryMin: 10, price: 100_000 } as const;

export const areaLabel = (area: string | null | undefined): string => AREAS.find((item) => item.value === area)?.label ?? AREAS[1].label;

// One requirement per line; blank lines are dropped.
export const parseRequirements = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

// Empty, not a number or <= 0 -> null (no price). Accepts "49,90" and "49.90".
export const parsePrice = (text: string): Price | null => {
  const value = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(value) || value <= 0) return null;
  return { amount: Math.round(value * 100) / 100, currency: 'USD' };
};

export const formatPrice = (price: Price | null | undefined): string | null => {
  if (!price || !(price.amount > 0)) return null;
  const amount = Number.isInteger(price.amount) ? String(price.amount) : price.amount.toFixed(2);
  return `${amount} ${price.currency || 'USD'}`;
};

// 200 -> "3 h 20 min", 45 -> "45 min", 0 -> null.
export const formatMinutes = (total: number): string | null => {
  const minutes = Math.round(total);
  if (!(minutes > 0)) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

export type FieldInput = { title: string; summary: string; outcome: string; audience: string; requirements: string; price: string };
export type FieldErrors = Partial<Record<keyof FieldInput, string>>;

export const validateFields = (input: FieldInput): FieldErrors => {
  const errors: FieldErrors = {};
  if (input.title.trim().length < 3) errors.title = 'El título necesita al menos 3 caracteres.';
  if (input.outcome.trim().length > LIMITS.outcome) errors.outcome = `Máximo ${LIMITS.outcome} caracteres.`;
  if (input.audience.trim().length > LIMITS.audience) errors.audience = `Máximo ${LIMITS.audience} caracteres.`;
  const lines = parseRequirements(input.requirements);
  if (lines.length > LIMITS.requirements) errors.requirements = `Máximo ${LIMITS.requirements} requisitos (uno por línea).`;
  else if (lines.some((line) => line.length > LIMITS.requirement)) errors.requirements = `Cada requisito admite hasta ${LIMITS.requirement} caracteres.`;
  const priceText = input.price.trim();
  if (priceText) {
    const value = Number(priceText.replace(',', '.'));
    if (!Number.isFinite(value)) errors.price = 'Escribe un número, por ejemplo 49.90.';
    else if (value > LIMITS.price) errors.price = `El precio máximo es ${LIMITS.price} USD.`;
  }
  return errors;
};

export type ReadinessInput = { summary: string; hasCover: boolean; lessonCount: number; outcome: string; published: boolean };
export type ReadinessItem = { key: string; label: string; ok: boolean; warning?: string };

// Advisory only: never blocks saving.
export const readiness = (input: ReadinessInput): ReadinessItem[] => {
  const noLessons = input.lessonCount < 1;
  const noCover = !input.hasCover;
  return [
    { key: 'summary', label: 'Tiene resumen (mínimo 10 caracteres)', ok: input.summary.trim().length >= LIMITS.summaryMin },
    { key: 'cover', label: 'Tiene portada', ok: !noCover, warning: input.published && noCover ? 'Publicado sin portada' : undefined },
    { key: 'lessons', label: 'Tiene al menos 1 lección', ok: !noLessons, warning: input.published && noLessons ? 'Publicado sin lecciones' : undefined },
    { key: 'outcome', label: 'Explica qué aprenderá el alumno', ok: input.outcome.trim().length > 0 },
    { key: 'published', label: 'Está publicado', ok: input.published },
  ];
};

export type SortKey = 'recent' | 'title' | 'students';
export type StatusFilter = 'all' | 'draft' | 'published';

type Listable = { title: string; slug: string; published: boolean; students: number };

export const filterAndSort = <T extends Listable>(courses: T[], term: string, status: StatusFilter, sort: SortKey): T[] => {
  const needle = term.trim().toLowerCase();
  const shown = courses.filter((course) => {
    if (status === 'draft' && course.published) return false;
    if (status === 'published' && !course.published) return false;
    return !needle || course.title.toLowerCase().includes(needle) || course.slug.toLowerCase().includes(needle);
  });
  // The API lists newest first: "recent" keeps that order (Array.sort is stable).
  if (sort === 'title') return [...shown].sort((a, b) => a.title.localeCompare(b.title, 'es'));
  if (sort === 'students') return [...shown].sort((a, b) => b.students - a.students);
  return shown;
};
