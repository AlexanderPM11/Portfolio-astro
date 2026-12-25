// Same-origin JSON client + toast for the student portal. Never builds HTML from API data.

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_MS = 15_000;

export async function request<T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> {
  if (!path.startsWith('/api/')) throw new HttpError('Ruta no válida.', 0);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const message = data && typeof data.error === 'string' ? data.error : 'No se pudo completar la acción.';
      throw new HttpError(message, res.status);
    }
    return data as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const aborted = (error as Error)?.name === 'AbortError';
    throw new HttpError(aborted ? 'La solicitud tardó demasiado. Inténtalo de nuevo.' : 'No se pudo conectar. Revisa tu conexión.', 0);
  } finally {
    clearTimeout(timer);
  }
}

let host: HTMLElement | null = null;

export function toast(message: string, kind: 'error' | 'ok' = 'error'): void {
  if (!host) {
    host = document.createElement('div');
    host.className = 'fixed inset-x-4 bottom-4 z-[70] flex flex-col items-center gap-2 sm:items-end';
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', 'Notificaciones');
    document.body.appendChild(host);
  }
  const item = document.createElement('p');
  item.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  item.className =
    'max-w-sm rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur ' +
    (kind === 'error' ? 'border-red-400/40 bg-surface-3 text-red-200' : 'border-green-400/40 bg-surface-3 text-green-200');
  item.textContent = message;
  host.appendChild(item);
  setTimeout(() => item.remove(), 5000);
}
