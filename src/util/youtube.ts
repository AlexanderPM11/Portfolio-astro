// YouTube link helpers shared by the admin UI (and testable without a DOM). Never throw.

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const ID_FIRST_SEGMENTS = new Set(['embed', 'shorts', 'live', 'v']);

// Returns the 11-char video id of a YouTube link (watch?v=, youtu.be/, /embed/, /shorts/, /live/), or null.
export const extractYoutubeId = (input: unknown): string | null => {
  try {
    if (typeof input !== 'string') return null;
    let raw = input.trim();
    if (!raw || /\s/.test(raw)) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);
    let candidate: string | null = null;
    if (SHORT_HOSTS.has(host)) candidate = parts[0] ?? null;
    else if (HOSTS.has(host)) {
      if (parts[0] === 'watch') candidate = url.searchParams.get('v');
      else if (ID_FIRST_SEGMENTS.has(parts[0] ?? '')) candidate = parts[1] ?? null;
    }
    return candidate && ID.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
};

export const embedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;

export const thumbnailUrl = (id: string): string => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
