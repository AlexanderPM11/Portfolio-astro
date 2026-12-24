import { expect, test } from '@playwright/test';
import { stubExternals } from './helpers';

// No published course: nothing is offered, and a draft has neither a page nor a trace.
test('catálogo vacío: invita a sugerir un tema y no muestra ofertas', async ({ page }) => {
  const { calls } = await stubExternals(page);
  await page.goto('/cursos');
  await expect(page.getByRole('heading', { name: '¿Qué te gustaría aprender?' })).toBeVisible();
  await expect(page.locator('[data-course]')).toHaveCount(0);
  expect(await page.content()).not.toContain('Borrador que no debe verse');
  await expect(page.getByText('no confirma inscripción, reserva ni pago')).toBeVisible();

  await page.locator('#tema-name').fill('Ana');
  await page.locator('#tema-email').fill('ana@example.com');
  await page.locator('#tema-message').fill('Me gustaría un curso de Flutter.');
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
  expect(calls[0].template_params.service).toBe('[Curso] Sugerencia de tema');
});

test('el borrador no tiene ficha', async ({ page }) => {
  await stubExternals(page);
  expect((await page.goto('/cursos/borrador'))?.status()).toBe(404);
});

test('la portada ofrece proponer un tema cuando no hay cursos', async ({ page }) => {
  await stubExternals(page);
  await page.goto('/');
  const intent = page.locator('#intent');
  await expect(intent.getByRole('link', { name: /Proponer un tema/ })).toHaveAttribute('href', '/cursos#tema');
  await expect(intent.getByText('Todavía no hay cursos publicados')).toBeVisible();
});
