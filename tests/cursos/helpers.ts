import type { Page, Route } from '@playwright/test';

export type InquiryCall = { name: string; email: string; subject: string; message: string };

export type Mode = 'ok' | 'fail' | 'slow';

// Blocks every external service and records what would have been posted to the site's own
// mail endpoint. Nothing reaches the real SMTP server.
export async function stubExternals(page: Page, state: { mode: Mode } = { mode: 'ok' }) {
  const calls: InquiryCall[] = [];
  await page.addInitScript(() => localStorage.setItem('visitor_notified_timestamp', String(Date.now())));
  await page.route(/embed\.tawk\.to|ipapi\.co|ipwho\.is/, (route) => route.abort());
  await page.route('**/api/visit', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await page.route('**/api/inquiries', async (route: Route) => {
    calls.push(route.request().postDataJSON());
    if (state.mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 800));
    if (state.mode === 'fail') return route.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"fail"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  return { calls, state };
}

export const FIXTURE = {
  available: { slug: 'backend-csharp-dotnet', title: 'Backend con C# y .NET desde cero' },
  upcoming: { slug: 'automatizacion-n8n-ia', title: 'Automatización con n8n e IA' },
  closed: { slug: 'apis-rest-cerrado', title: 'APIs REST con ASP.NET Core' },
  draftTitle: 'Curso en borrador que no debe verse',
};

export const EMAIL = 'alexanderrpolanco11@gmail.com';
