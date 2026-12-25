import {
  computeProgress,
  flattenLessons,
  formatDuration,
  isHttpUrl,
  moduleCounts,
  neighbors,
  parseLessonId,
  pickInitialLesson,
  type FlatLesson,
  type PortalModule,
  type Progress,
} from '../../util/lessonNav.ts';
import { HttpError, request, toast } from './http.ts';

type PlayerFile = { id: string; lessonId: number | null; originalName: string };
type PlayerData = { slug: string; modules: PortalModule[]; files: PlayerFile[]; progress: Progress; lastLessonId: number | null };

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const raw = document.getElementById('player-data')?.textContent;

const NOT_COMPLETED = 'Marcar como completada';
const COMPLETED = 'Completada ✓ · Deshacer';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

if (raw) init(JSON.parse(raw) as PlayerData);

function init(data: PlayerData): void {
  const { slug, modules, files } = data;
  const base = `/api/portal/courses/${encodeURIComponent(slug)}`;
  let progress: Progress = data.progress;
  let flat: FlatLesson[] = flattenLessons(modules);
  let current: FlatLesson | null = null;
  let pending = false;
  const openModules = new Set<number>();

  const refs = {
    video: $('pl-video'),
    meta: $('pl-meta'),
    title: $('pl-title'),
    body: $('pl-body'),
    resources: $('pl-resources'),
    resourcesList: $('pl-resources-list'),
    prev: $<HTMLButtonElement>('pl-prev'),
    next: $<HTMLButtonElement>('pl-next'),
    complete: $<HTMLButtonElement>('pl-complete'),
    prompt: $('pl-next-prompt'),
    promptBtn: $<HTMLButtonElement>('pl-next-prompt-btn'),
    empty: $('pl-empty'),
    outline: $('pl-outline'),
    outlineWrap: $('pl-outline-wrap'),
    toggle: $<HTMLButtonElement>('pl-toggle-outline'),
    status: $('pl-status'),
    congrats: $('pl-congrats'),
    lesson: $('pl-lesson'),
  };

  const announce = (message: string) => {
    refs.status.textContent = '';
    setTimeout(() => (refs.status.textContent = message), 50);
  };

  // ---- progress ---------------------------------------------------------------------------------
  function renderProgress(): void {
    document.querySelectorAll<HTMLElement>('[data-progress-text]').forEach((node) => {
      node.textContent = `${progress.completed} de ${progress.total} lecciones`;
    });
    document.querySelectorAll<HTMLElement>('[data-progress-percent]').forEach((node) => {
      node.textContent = `${progress.percent}%`;
    });
    document.querySelectorAll<HTMLElement>('[data-progress-bar]').forEach((bar) => {
      bar.setAttribute('aria-valuenow', String(progress.percent));
      const fill = bar.querySelector<HTMLElement>('[data-progress-fill]');
      if (fill) fill.style.width = `${progress.percent}%`;
    });
    refs.congrats.hidden = !(progress.total > 0 && progress.completed === progress.total);
  }

  // ---- outline ----------------------------------------------------------------------------------
  function renderOutline(): void {
    const counts = moduleCounts(modules);
    refs.outline.replaceChildren();
    for (const module of modules) {
      const isOpen = openModules.has(module.id);
      const group = el('div', 'border-b border-white/10 last:border-0');
      const heading = el('h3');
      const toggle = el(
        'button',
        'flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400',
      );
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.setAttribute('aria-controls', `pl-mod-${module.id}`);
      const label = el('span', 'min-w-0 break-words', module.title);
      const count = counts[module.id];
      const badge = el('span', 'shrink-0 text-xs font-normal text-slate-300', `${count.completed}/${count.total}`);
      badge.setAttribute('aria-label', `${count.completed} de ${count.total} completadas`);
      toggle.append(label, badge);
      heading.append(toggle);

      const list = el('ul', 'pb-2');
      list.id = `pl-mod-${module.id}`;
      list.hidden = !isOpen;
      toggle.addEventListener('click', () => {
        const open = list.hidden;
        list.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) openModules.add(module.id);
        else openModules.delete(module.id);
      });

      for (const lesson of module.lessons) {
        const isCurrent = current?.id === lesson.id;
        const link = el(
          'a',
          'flex min-h-11 items-start gap-3 rounded-xl px-3 py-2 text-sm hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400 ' +
            (isCurrent ? 'bg-orange-500/15 font-semibold text-orange-300' : 'text-slate-300'),
        );
        link.href = `?leccion=${lesson.id}`;
        link.dataset.lessonId = String(lesson.id);
        if (isCurrent) link.setAttribute('aria-current', 'page');
        const mark = el(
          'span',
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ' +
            (lesson.completed ? 'border-green-400 bg-green-400/20 text-green-300' : 'border-white/30 text-transparent'),
          '✓',
        );
        mark.setAttribute('aria-hidden', 'true');
        const text = el('span', 'min-w-0 flex-1 break-words', lesson.title);
        if (lesson.completed) text.append(el('span', 'sr-only', ' (completada)'));
        link.append(mark, text);
        const duration = formatDuration(lesson.durationMinutes);
        if (duration) link.append(el('span', 'shrink-0 text-xs text-slate-400', duration));
        const item = el('li');
        item.append(link);
        list.append(item);
      }
      group.append(heading, list);
      refs.outline.append(group);
    }
  }

  // ---- lesson view ------------------------------------------------------------------------------
  function renderVideo(lesson: FlatLesson): void {
    refs.video.replaceChildren();
    if (lesson.youtubeId && /^[\w-]{11}$/.test(lesson.youtubeId)) {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${lesson.youtubeId}?rel=0&modestbranding=1`;
      frame.title = `Video: ${lesson.title}`;
      frame.className = 'h-full w-full';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.loading = 'lazy';
      frame.allowFullscreen = true;
      refs.video.append(frame);
      return;
    }
    const panel = el('div', 'flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-gray-300');
    if (isHttpUrl(lesson.videoUrl)) {
      panel.append(el('p', 'text-sm', 'Este video se abre en otra pestaña.'));
      const link = el(
        'a',
        'inline-flex min-h-11 items-center rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-400',
        'Ver video',
      );
      link.href = lesson.videoUrl as string;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      panel.append(link);
    } else {
      panel.append(el('p', 'text-sm', 'Esta lección no tiene video.'));
    }
    refs.video.append(panel);
  }

  function renderCompleteButton(): void {
    if (!current) return;
    const done = current.completed;
    refs.complete.textContent = done ? COMPLETED : NOT_COMPLETED;
    refs.complete.disabled = pending;
    refs.complete.className =
      'inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold disabled:opacity-60 ' +
      (done ? 'border border-green-400/50 text-green-300 hover:bg-green-400/10' : 'bg-orange-500 text-white hover:bg-orange-400');
  }

  function renderLesson(lesson: FlatLesson): void {
    current = lesson;
    openModules.add(lesson.moduleId);
    renderVideo(lesson);
    const duration = formatDuration(lesson.durationMinutes);
    refs.meta.textContent = [lesson.moduleTitle, duration, `Lección ${lesson.index + 1} de ${flat.length}`].filter(Boolean).join(' · ');
    refs.title.textContent = lesson.title;
    refs.body.textContent = lesson.body;
    refs.body.hidden = !lesson.body;

    const attached = files.filter((file) => file.lessonId === lesson.id);
    refs.resources.hidden = attached.length === 0;
    refs.resourcesList.replaceChildren(
      ...attached.map((file) => {
        const link = el('a', 'text-orange-300 underline', file.originalName);
        link.href = `/api/files/${encodeURIComponent(file.id)}`;
        const item = el('li');
        item.append(link);
        return item;
      }),
    );

    const { prev, next } = neighbors(flat, lesson.id);
    refs.prev.disabled = !prev;
    refs.next.disabled = !next;
    refs.prompt.hidden = true;
    renderCompleteButton();
    renderOutline();
  }

  function select(lesson: FlatLesson, mode: 'push' | 'replace' | 'none', moveFocus: boolean): void {
    if (mode !== 'none') {
      const url = new URL(location.href);
      url.searchParams.set('leccion', String(lesson.id));
      history[mode === 'push' ? 'pushState' : 'replaceState']({ lesson: lesson.id }, '', url);
    }
    renderLesson(lesson);
    request('POST', `${base}/lessons/${lesson.id}/visit`).catch(() => undefined);
    if (moveFocus) {
      refs.title.focus({ preventScroll: true });
      refs.lesson.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  const go = (lesson: FlatLesson | null) => lesson && select(lesson, 'push', true);

  // ---- completion toggle ------------------------------------------------------------------------
  async function toggleComplete(): Promise<void> {
    if (!current || pending) return;
    const target = flat.find((lesson) => lesson.id === current!.id)!;
    const lessonRef = modules.flatMap((m) => m.lessons).find((lesson) => lesson.id === target.id)!;
    const next = !lessonRef.completed;
    const previousProgress = progress;
    pending = true;
    lessonRef.completed = next; // optimistic
    flat = flattenLessons(modules);
    current = flat.find((lesson) => lesson.id === target.id)!;
    progress = computeProgress(flat);
    renderProgress();
    renderOutline();
    renderCompleteButton();
    try {
      const res = await request<{ progress: Progress }>('PUT', `${base}/lessons/${target.id}/progress`, { completed: next });
      if (res?.progress) progress = res.progress;
      renderProgress();
      announce(
        next
          ? `Lección completada. Progreso: ${progress.percent}%.`
          : `Lección marcada como pendiente. Progreso: ${progress.percent}%.`,
      );
      if (next && neighbors(flat, target.id).next) refs.prompt.hidden = false;
    } catch (error) {
      lessonRef.completed = !next; // roll back
      flat = flattenLessons(modules);
      current = flat.find((lesson) => lesson.id === target.id)!;
      progress = previousProgress;
      renderProgress();
      renderOutline();
      toast(error instanceof HttpError ? error.message : 'No se pudo guardar tu progreso.');
    } finally {
      pending = false;
      renderCompleteButton();
    }
  }

  // ---- wiring -----------------------------------------------------------------------------------
  refs.outline.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-lesson-id]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const lesson = flat.find((item) => item.id === Number(link.dataset.lessonId));
    if (lesson && lesson.id !== current?.id) go(lesson);
    else if (lesson) refs.title.focus();
  });
  refs.prev.addEventListener('click', () => current && go(neighbors(flat, current.id).prev));
  refs.next.addEventListener('click', () => current && go(neighbors(flat, current.id).next));
  refs.promptBtn.addEventListener('click', () => current && go(neighbors(flat, current.id).next));
  refs.complete.addEventListener('click', toggleComplete);
  refs.toggle.addEventListener('click', () => {
    const open = refs.outlineWrap.hidden;
    refs.outlineWrap.hidden = !open;
    refs.toggle.setAttribute('aria-expanded', String(open));
  });
  window.addEventListener('popstate', () => {
    const wanted = pickInitialLesson(flat, parseLessonId(new URL(location.href).searchParams.get('leccion')), data.lastLessonId);
    if (wanted && wanted.id !== current?.id) select(wanted, 'none', true);
  });

  // ---- start ------------------------------------------------------------------------------------
  renderProgress();
  if (flat.length === 0) {
    refs.video.hidden = true;
    refs.empty.hidden = false;
    for (const node of [refs.meta, refs.title, refs.body, refs.prev, refs.next, refs.complete, refs.toggle]) node.hidden = true;
    refs.outlineWrap.hidden = true;
  } else {
    const first = pickInitialLesson(flat, parseLessonId(new URL(location.href).searchParams.get('leccion')), data.lastLessonId)!;
    select(first, 'replace', false);
  }
}
