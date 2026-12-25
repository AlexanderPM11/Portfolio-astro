import type { APIRoute } from 'astro';
import { logout } from '../../../server/bff';
import { proxyRequest } from '../../../server/proxy';

export const prerender = false;

export const POST: APIRoute = ({ request }) => logout(request);

export const ALL: APIRoute = ({ request }) => proxyRequest(request);
