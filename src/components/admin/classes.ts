// Shared Tailwind class strings for the admin UI (Astro components and client scripts).
// They only use theme tokens already remapped for light/dark in src/styles/theme.css.

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500';

export const input =
  'w-full min-h-11 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-white placeholder-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-60';
export const label = 'block text-sm font-medium text-gray-200';
export const hint = 'mt-1 text-xs text-gray-400';

const btn = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold motion-safe:transition disabled:cursor-not-allowed disabled:opacity-50 ${ring}`;
export const btnPrimary = `${btn} bg-orange-500 text-white hover:bg-orange-400`;
export const btnSecondary = `${btn} border border-white/15 text-gray-200 hover:bg-white/10`;
export const btnAccent = `${btn} border border-orange-400/50 text-orange-300 hover:bg-orange-400/10`;
export const btnDanger = `${btn} border border-red-400/50 text-red-300 hover:bg-red-400/10`;
export const btnDangerSolid = `${btn} bg-red-600 text-white hover:bg-red-500`;
export const iconBtn = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 text-gray-300 motion-safe:transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 ${ring}`;
export const iconBtnDanger = `${iconBtn} hover:border-red-400/60 hover:text-red-300`;

export const card = 'rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6';
export const sectionTitle = 'text-lg font-bold text-white';

export const badge = {
  ok: 'inline-flex items-center rounded-full bg-green-400/15 px-2.5 py-0.5 text-xs font-semibold text-green-200',
  muted: 'inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-gray-300',
  warn: 'inline-flex items-center rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200',
  info: 'inline-flex items-center rounded-full bg-sky-400/15 px-2.5 py-0.5 text-xs font-semibold text-sky-200',
};

export const dialog =
  'm-auto w-[min(92vw,36rem)] max-h-[90dvh] overflow-y-auto rounded-3xl border border-white/10 bg-surface-2 p-0 text-white shadow-2xl backdrop:bg-black/60';
export const drawer =
  'm-0 ml-auto h-dvh max-h-none w-full max-w-xl overflow-y-auto rounded-none border-l border-white/10 bg-surface-2 p-0 text-white shadow-2xl backdrop:bg-black/60';
