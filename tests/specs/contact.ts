import { expect, type Page } from '@playwright/test';

// Formulario de contacto general de la portada (componente compartido, ids con prefijo "contact").
export async function testContactValidation(page: Page) {
  await page.goto('/');

  const form = page.locator('#contact-form');
  await expect(form).toBeVisible();

  await expect(page.locator('#contact-name')).toHaveAttribute('required', '');
  await expect(page.locator('#contact-email')).toHaveAttribute('required', '');
  await expect(page.locator('#contact-message')).toHaveAttribute('required', '');

  // Enviar vacío muestra los errores asociados y no envía nada.
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
  await expect(page.locator('#contact-name-error')).toHaveText('Escribe tu nombre.');
  await expect(page.locator('#contact-name')).toHaveAttribute('aria-invalid', 'true');
}

export async function testContactSubmit(page: Page) {
  // El envío real lo hace el servidor por SMTP; aquí se intercepta el endpoint del sitio.
  await page.route('**/api/inquiries', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }),
  );

  await page.goto('/');

  await page.locator('#contact-name').fill('Alexander Test');
  await page.locator('#contact-email').fill('alexander.test@example.com');
  await page.locator('#contact-subject').fill('[Contacto] Desarrollo Web');
  await page.locator('#contact-message').fill('Hola Alexander, esta es una prueba de envío exitoso.');
  await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();

  await expect(
    page.getByRole('status').filter({ hasText: 'Tu consulta se envió. Te responderé por correo' }),
  ).toBeVisible();

  await expect(page.locator('#contact-name')).toHaveValue('');
  await expect(page.locator('#contact-email')).toHaveValue('');
  await expect(page.locator('#contact-message')).toHaveValue('');
}
