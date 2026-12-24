// Privacy-safe events. Only public identifiers travel: never names, emails or message text.
export type EventName = 'course_viewed' | 'inquiry_opened' | 'mailto_clicked' | 'inquiry_sent';

const ALLOWED_KEYS = ['course', 'area', 'kind'] as const;
const PUBLIC_ID = /^[a-z0-9-]{1,60}$/;

export type EventProps = Partial<Record<(typeof ALLOWED_KEYS)[number], string>>;

// Keeps only whitelisted keys whose values look like public ids (slugs, area ids, context kinds).
export const sanitizeProps = (props: Record<string, unknown>): EventProps => {
  const clean: EventProps = {};
  for (const key of ALLOWED_KEYS) {
    const value = props[key];
    if (typeof value === 'string' && PUBLIC_ID.test(value)) clean[key] = value;
  }
  return clean;
};

type Sink = { dataLayer?: unknown[] };

// Delivery: a DOM event (always), dataLayer when a tag manager defines it, and a beacon to
// PUBLIC_ANALYTICS_URL when that is configured. Nothing is sent if none of those exist.
export const track = (name: EventName, props: Record<string, unknown> = {}) => {
  if (typeof window === 'undefined') return;
  const detail = { name, ...sanitizeProps(props) };
  window.dispatchEvent(new CustomEvent('portfolio:analytics', { detail }));
  (window as unknown as Sink).dataLayer?.push({ event: name, ...detail });
  const endpoint = import.meta.env.PUBLIC_ANALYTICS_URL;
  if (endpoint && navigator.sendBeacon) {
    navigator.sendBeacon(endpoint, new Blob([JSON.stringify(detail)], { type: 'application/json' }));
  }
};
