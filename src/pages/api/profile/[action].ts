import type { APIRoute } from 'astro';
import { PROFILE_ACTIONS, profileAction } from '../../../server/bff';
import { proxyRequest } from '../../../server/proxy';

export const prerender = false;

// Form posts of the profile page. GET avatar (and the REST verbs) go through the proxy.
export const POST: APIRoute = ({ request, params }) =>
  PROFILE_ACTIONS.has(params.action ?? '') ? profileAction(request, params.action) : proxyRequest(request);

export const ALL: APIRoute = ({ request }) => proxyRequest(request);
