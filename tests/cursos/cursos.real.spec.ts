import { expect, test } from '@playwright/test';
import { stubExternals } from './helpers';

// Real content: the three course ideas are drafts, so nothing is published.
test('catálogo vacío: invita a sugerir un tema y no muestra ofertas', async ({ page }) => {
  const { calls } = await stubExternals(page);
  await page.goto('/cursos');
  await expect(page.getByRole('heading', { name: '¿Qué te gustaría aprender?' })).toBeVisible();
  await expect(page.locator('[data-course]')).toHaveCount(0);
  for (const title of ['Backend con C# y .NET desde cero', 'Automatización con n8n e IA', 'APIs REST con ASP.NET Core']) {
    expect(await page.content()).not.toContain(title);
  }
  await expect(page.getByText('no confirma inscripción, reserva ni pago')).toBeVisible();

  await page.locator('#tema-name').fill('Ana');
  await page.locator('#tema-email').fill('ana@example.com');
  await page.locator('#tema-message').fill('Me gustaría un curso de Flutter.');
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
  expect(calls[0].template_params.service).toBe('[Curso] Sugerencia de tema');
});

test('los borradores no tienen ficha', async ({ page }) => {
  await stubExternals(page);
  for (const slug of ['backend-csharp-dotnet-desde-cero', 'automatizacion-n8n-ia', 'apis-rest-aspnet-core']) {
    expect((await page.goto(`/cursos/${slug}`))?.status()).toBe(404);
  }
});

test('la portada ofrece proponer un tema cuando no hay cursos', async ({ page }) => {
  await stubExternals(page);
  await page.goto('/');
  const intent = page.locator('#intent');
  await expect(intent.getByRole('link', { name: /Proponer un tema/ })).toHaveAttribute('href', '/cursos#tema');
  await expect(intent.getByText('Todavía no hay cursos publicados')).toBeVisible();
});
