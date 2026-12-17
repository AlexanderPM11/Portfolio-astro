const MAX_INPUT = 2000;
const SESSION_ID = /^[\w-]{1,64}$/;

export function parseChatRequest(body: any): { chatInput: string; sessionId: string } | null {
  const last = Array.isArray(body?.messages) ? body.messages.at(-1) : null;
  const chatInput = typeof last?.content === 'string' ? last.content.trim() : '';
  const sessionId = body?.sessionId;

  if (!chatInput || chatInput.length > MAX_INPUT) return null;
  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return null;

  return { chatInput, sessionId };
}

/** In-memory sliding window. Enough for a single standalone Node instance. */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return (key: string, now = Date.now()): boolean => {
    for (const [k, times] of hits) {
      if (now - times[times.length - 1] >= windowMs) hits.delete(k);
    }

    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) return false;

    hits.set(key, [...recent, now]);
    return true;
  };
}
