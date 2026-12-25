import { badge, btnDangerSolid, btnPrimary, btnSecondary, dialog as dialogClass, input as inputClass, label as labelClass } from '../../components/admin/classes.ts';

// Small DOM + fetch toolkit for the admin pages. Everything is built with createElement/textContent:
// user data never goes through innerHTML.

export type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined>;

export const append = (parent: ParentNode, children: Child[]) => {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(typeof child === 'object' ? child : document.createTextNode(String(child)));
  }
};

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = String(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  append(node, children);
  return node;
};

export const clear = (node: Element) => node.replaceChildren();

export const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta el elemento #${id}`);
  return node as T;
};

// ---- icons (static path data only) ---------------------------------------------------------------

const PATHS = {
  up: 'M4.5 15.75l7.5-7.5 7.5 7.5',
  down: 'M19.5 8.25l-7.5 7.5-7.5-7.5',
  pencil: 'M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125',
  trash: 'M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0',
  plus: 'M12 4.5v15m7.5-7.5h-15',
  grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
  x: 'M6 18L18 6M6 6l12 12',
  play: 'M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z',
} as const;

export const icon = (name: keyof typeof PATHS, size = 20, width = 2): SVGSVGElement => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'grip' ? '3' : String(width));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
};

// ---- fetch wrapper -------------------------------------------------------------------------------

export class ApiFailure extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const JSON_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 120_000;

type ApiInit = { method?: string; body?: unknown; timeoutMs?: number };

// Same-origin call to /api/<path>. Sends JSON (or FormData untouched), parses `{ error }` on failures.
export const api = async <T = unknown>(path: string, init: ApiInit = {}): Promise<T> => {
  const isForm = init.body instanceof FormData;
  const headers: Record<string, string> = { accept: 'application/json' };
  let body: BodyInit | undefined;
  if (isForm) body = init.body as FormData;
  else if (init.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(init.body);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? (isForm ? UPLOAD_TIMEOUT_MS : JSON_TIMEOUT_MS));
  let res: Response;
  try {
    res = await fetch(path.startsWith('/api/') ? path : `/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body,
      credentials: 'same-origin',
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw new ApiFailure('La solicitud tardó demasiado. Inténtalo de nuevo.', 0);
    throw new ApiFailure('No se pudo conectar con el servidor.', 0);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) {
    location.assign('/acceso');
    throw new ApiFailure('Tu sesión expiró.', 401);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
    const message = typeof data?.error === 'string' && data.error ? data.error : res.status === 403 ? 'No tienes permiso para hacer esto.' : 'No se pudo completar la acción.';
    throw new ApiFailure(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => undefined)) as T;
};

export const errorMessage = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Ocurrió un error inesperado.');

// ---- toasts --------------------------------------------------------------------------------------

export const toast = (message: string, kind: 'ok' | 'error' = 'ok') => {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const tone = kind === 'ok' ? 'border-green-400/40 bg-surface-2 text-green-200' : 'border-red-400/50 bg-surface-2 text-red-200';
  const node = h(
    'div',
    { class: `pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl ${tone}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { class: 'min-w-0 break-words' }, message),
  );
  const close = h('button', { type: 'button', class: 'shrink-0 rounded-lg p-1 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500', 'aria-label': 'Cerrar aviso' }, icon('x', 16));
  close.addEventListener('click', () => node.remove());
  node.append(close);
  region.append(node);
  setTimeout(() => node.remove(), kind === 'error' ? 8000 : 4500);
};

// ---- dialogs -------------------------------------------------------------------------------------

// Clicking the backdrop (the <dialog> element itself, the content has its own wrapper) closes it.
export const closeOnBackdrop = (dialog: HTMLDialogElement) => {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close('cancel');
  });
};

let dialogSeq = 0;

type ConfirmOptions = { title: string; message: string; confirmLabel?: string; danger?: boolean };

export const confirmDialog = ({ title, message, confirmLabel = 'Confirmar', danger = false }: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => {
    const id = `confirm-${++dialogSeq}`;
    const cancel = h('button', { type: 'button', class: btnSecondary, autofocus: true }, 'Cancelar');
    const ok = h('button', { type: 'button', class: danger ? btnDangerSolid : btnPrimary }, confirmLabel);
    const dialog = h(
      'dialog',
      { class: dialogClass, 'aria-labelledby': `${id}-t`, 'aria-describedby': `${id}-m` },
      h(
        'div',
        { class: 'space-y-4 p-6' },
        h('h2', { id: `${id}-t`, class: 'text-lg font-bold' }, title),
        h('p', { id: `${id}-m`, class: 'text-sm text-gray-300' }, message),
        h('div', { class: 'flex flex-wrap justify-end gap-3 pt-2' }, cancel, ok),
      ),
    );
    cancel.addEventListener('click', () => dialog.close('cancel'));
    ok.addEventListener('click', () => dialog.close('ok'));
    closeOnBackdrop(dialog);
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'ok';
      dialog.remove();
      resolve(confirmed);
    });
    document.body.append(dialog);
    dialog.showModal();
  });

type PromptOptions = { title: string; label: string; value?: string; confirmLabel?: string; minLength?: number; maxLength?: number };

export const promptDialog = ({ title, label, value = '', confirmLabel = 'Guardar', minLength = 2, maxLength = 120 }: PromptOptions): Promise<string | null> =>
  new Promise((resolve) => {
    const id = `prompt-${++dialogSeq}`;
    const field = h('input', { id: `${id}-i`, class: inputClass, minlength: minLength, maxlength: maxLength, required: true, value, autocomplete: 'off' });
    const cancel = h('button', { type: 'button', class: btnSecondary }, 'Cancelar');
    const form = h(
      'form',
      { class: 'space-y-4 p-6', method: 'dialog' },
      h('h2', { id: `${id}-t`, class: 'text-lg font-bold' }, title),
      h('div', {}, h('label', { for: `${id}-i`, class: labelClass }, label), field),
      h('div', { class: 'flex flex-wrap justify-end gap-3 pt-2' }, cancel, h('button', { type: 'submit', class: btnPrimary }, confirmLabel)),
    );
    const dialog = h('dialog', { class: dialogClass, 'aria-labelledby': `${id}-t` }, form);
    let result: string | null = null;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = field.value.trim();
      if (text.length < minLength) {
        field.focus();
        return;
      }
      result = text;
      dialog.close('ok');
    });
    cancel.addEventListener('click', () => dialog.close('cancel'));
    closeOnBackdrop(dialog);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
    field.select();
  });

// ---- formatting ----------------------------------------------------------------------------------

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });
const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

export const formatDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
};

export const timeAgo = (iso: string | null | undefined): string => {
  if (!iso) return 'Sin actividad';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return 'hace un momento';
};

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export const levelLabel = (level: string): string => (level ? level[0].toUpperCase() + level.slice(1) : '');

export const debounce = <A extends unknown[]>(fn: (...args: A) => void, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};

export const publishedBadge = (published: boolean): HTMLElement => h('span', { class: published ? badge.ok : badge.muted }, published ? 'Publicado' : 'Borrador');

// Disables a button (and shows a busy label) while an async action runs.
export const busy = async <T>(button: HTMLButtonElement, label: string, run: () => Promise<T>): Promise<T> => {
  const previous = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = label;
  try {
    return await run();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = previous;
  }
};
