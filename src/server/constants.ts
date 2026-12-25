export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: location, ...headers } });
