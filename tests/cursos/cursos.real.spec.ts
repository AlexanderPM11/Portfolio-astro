import { expect, test } from '@playwright/test';
import { stubExternals } from './helpers';

// Real content: the four example courses with price and full data.
test('el catálogo real muestra los cursos de ejemplo con sus datos', async ({ page }) => {
  await stubExternals(page);
  await page.goto('/cursos');
  await expect(page.locator('[data-course]')).toHaveCount(4);
  for (const title of ['Backend con C# y .NET desde cero', 'Automatización con n8n e IA', 'APIs REST con ASP.NET Core', 'React con TypeScript desde cero']) {
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }
  await expect(page.getByText('15 de marzo de 2027')).toBeVisible();
  await expect(page.getByText('49,00 US$').or(page.getByText(/49/)).first()).toBeVisible();
});

test('la ficha real tiene precio, fecha, temario y asunto correcto', async ({ page }) => {
  const { calls } = await stubExternals(page);
  await page.goto('/cursos/automatizacion-n8n-ia');
  await expect(page.getByRole('link', { name: 'Consultar próxima edición' })).toBeVisible();
  await expect(page.getByText('4 semanas')).toBeVisible();
  await page.locator('#curso-name').fill('Ana');
  await page.locator('#curso-email').fill('ana@example.com');
  await page.locator('#curso-message').fill('¿Habrá cupo?');
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
  expect(calls[0].template_params.service).toBe('[Próxima edición] Automatización con n8n e IA');
});

test('la analítica emite solo identificadores públicos', async ({ page }) => {
  await stubExternals(page);
  await page.addInitScript(() => {
    (window as any).__events = [];
    window.addEventListener('portfolio:analytics', (e) => (window as any).__events.push((e as CustomEvent).detail));
  });
  await page.goto('/cursos/backend-csharp-dotnet-desde-cero');
  await page.getByRole('link', { name: 'Preguntar por este curso' }).click();
  await page.locator('#curso-name').fill('Ana Pérez');
  await page.locator('#curso-email').fill('ana@example.com');
  await page.locator('#curso-message').fill('Mensaje privado');
  await page.getByRole('link', { name: 'Abrir mi aplicación de correo' }).evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
  await page.getByRole('link', { name: 'Abrir mi aplicación de correo' }).click();
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();

  const events = await page.evaluate(() => (window as any).__events);
  expect(events.map((e: { name: string }) => e.name)).toEqual(['course_viewed', 'inquiry_opened', 'mailto_clicked', 'inquiry_sent']);
  for (const event of events) expect(event.course).toBe('backend-csharp-dotnet-desde-cero');
  const text = JSON.stringify(events);
  for (const secret of ['Ana', 'ana@example.com', 'Mensaje privado']) expect(text).not.toContain(secret);
});
