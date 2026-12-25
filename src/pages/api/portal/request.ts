import type { APIRoute } from 'astro';
import { portalRequest } from '../../../server/bff';
import { proxyRequest } from '../../../server/proxy';

export const prerender = false;

export const POST: APIRoute = ({ request }) => portalRequest(request);

export const ALL: APIRoute = ({ request }) => proxyRequest(request);
