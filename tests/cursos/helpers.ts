import type { Page, Route } from '@playwright/test';

export type EmailJsCall = {
  service_id: string;
  template_id: string;
  user_id: string;
  template_params: { name: string; email: string; message: string; service: string };
};

export type Mode = 'ok' | 'fail' | 'slow';

// Blocks every external service and records what would have been sent through EmailJS.
export async function stubExternals(page: Page, state: { mode: Mode } = { mode: 'ok' }) {
  const calls: EmailJsCall[] = [];
  await page.addInitScript(() => localStorage.setItem('visitor_notified_timestamp', String(Date.now())));
  await page.route(/embed\.tawk\.to|ipapi\.co|ipwho\.is/, (route) => route.abort());
  await page.route('https://api.emailjs.com/api/v1.0/email/send', async (route: Route) => {
    calls.push(route.request().postDataJSON());
    if (state.mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 800));
    if (state.mode === 'fail') return route.fulfill({ status: 500, contentType: 'text/plain', body: 'error' });
    return route.fulfill({ status: 200, contentType: 'text/plain', body: 'OK' });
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
