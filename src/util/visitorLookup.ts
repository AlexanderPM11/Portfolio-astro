import type { VisitorData } from './sendMessage';

export type VisitorLocation = { ip: string; city: string; region: string; country: string };

const BOT = /bot\b|bot\/|crawl|spider|slurp|googleother|facebookexternalhit|headlesschrome|lighthouse|pagespeed|curl\/|wget\/|python-|go-http-client|axios\//i;

/** Crawlers and link previewers also run scripts; they are not visitors. */
export function isBot(userAgent: string): boolean {
  return !userAgent.trim() || BOT.test(userAgent);
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const PROVIDERS: ((fetchFn: typeof fetch) => Promise<VisitorLocation | null>)[] = [
  async (fetchFn) => {
    const res = await fetchFn('https://ipapi.co/json/', { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const d = await res.json();
    // ipapi.co answers 200 with { error: true } when it throttles or is abused.
    if (d?.error || !text(d.ip)) return null;
    return { ip: text(d.ip), city: text(d.city), region: text(d.region), country: text(d.country_name) };
  },
  async (fetchFn) => {
    const res = await fetchFn('https://ipwho.is/', { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const d = await res.json();
    if (!d?.success || !text(d.ip)) return null;
    return { ip: text(d.ip), city: text(d.city), region: text(d.region), country: text(d.country) };
  },
];

/** Tries each provider in order. Returns null if none can locate the visitor (offline, blocker, rate limit). */
export async function lookupLocation(fetchFn: typeof fetch = fetch): Promise<VisitorLocation | null> {
  for (const provider of PROVIDERS) {
    try {
      const found = await provider(fetchFn);
      if (found) return found;
    } catch {
      // try the next provider
    }
  }
  return null;
}

export function toVisitorData(
  base: { time: string; userAgent: string; language: string; page: string },
  location: VisitorLocation | null,
): VisitorData {
  const field = (value?: string) => value || 'No disponible';
  return {
    ip: field(location?.ip),
    city: field(location?.city),
    region: field(location?.region),
    country: field(location?.country),
    time: base.time,
    userAgent: base.userAgent,
    language: base.language,
    page: base.page,
  };
}
