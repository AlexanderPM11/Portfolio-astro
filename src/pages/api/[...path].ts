import type { APIRoute } from 'astro';
import { proxyRequest } from '../../server/proxy';

export const prerender = false;

// Everything under /api/* that has no form adapter goes to the internal ASP.NET Core API.
const handler: APIRoute = ({ request }) => proxyRequest(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
