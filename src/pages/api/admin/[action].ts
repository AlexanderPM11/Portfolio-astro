import type { APIRoute } from 'astro';
import { ADMIN_ACTIONS, adminAction } from '../../../server/bff';
import { proxyRequest } from '../../../server/proxy';

export const prerender = false;

// Form posts of the admin pages. Anything else under /api/admin/<x> (the REST API) is proxied.
export const POST: APIRoute = ({ request, params }) =>
  ADMIN_ACTIONS.has(params.action ?? '') ? adminAction(request, params.action) : proxyRequest(request);

export const ALL: APIRoute = ({ request }) => proxyRequest(request);
