// Small helpers shared by the public API routes.
export const jsonResponse = (payload: object, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });

export const clientKey = (request: Request): string =>
  request.headers.get('cf-connecting-ip') ||
  request.headers.get('x-real-ip') ||
  request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
  'unknown';

// Browsers always send Origin on cross-site POSTs. A different site must not use this endpoint.
export const isSameOrigin = (request: Request): boolean => {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};
