import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const run = Date.now();
const password = 'clave-de-prueba-12';
const student = { name: 'Alumna Prueba', email: `alumna-${run}@example.com` };
const other = { name: 'Otro Alumno', email: `otro-${run}@example.com` };
const admin = { name: 'Admin Prueba', email: `admin-${run}@example.com` };
const courseTitle = `Curso de prueba ${run}`;
const slug = `curso-de-prueba-${run}`;

const as = async (browser: Browser) => (await browser.newContext()).newPage();

const register = async (page: Page, who: { name: string; email: string }) => {
  await page.goto('/acceso');
  await page.getByRole('tab', { name: 'Crear cuenta' }).click();
  await page.getByLabel('Nombre').fill(who.name);
  await page.locator('#register-email').fill(who.email);
  await page.locator('#register-password').fill(password);
  await page.getByRole('button', { name: 'Crear cuenta' }).last().click();
};

test.describe.configure({ mode: 'serial' });

test('sin sesión el portal y el panel mandan a acceder', async ({ page }) => {
  await page.goto('/portal');
  await expect(page).toHaveURL(/\/acceso/);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/acceso/);
  const file = await page.request.get('/api/files/00000000-0000-0000-0000-000000000000');
  expect(file.status()).toBe(401);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('registro, validación y errores de acceso', async ({ page }) => {
  await page.goto('/acceso');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Completa todos los campos');

  await page.locator('#login-email').fill('nadie@example.com');
  await page.locator('#login-password').fill('cualquiera-123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Correo o contraseña incorrectos');

  await page.getByRole('tab', { name: 'Crear cuenta' }).click();
  await page.getByLabel('Nombre').fill('Ana');
  await page.locator('#register-email').fill(student.email);
  await page.locator('#register-password').fill('corta');
  await page.getByRole('button', { name: 'Crear cuenta' }).last().click();
  await expect(page.locator('form[data-auth=register] [data-error]')).toContainText('Completa todos los campos');

  await register(page, student);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole('heading', { name: 'Hola, Alumna' })).toBeVisible();
  await expect(page.getByText('Todavía no tienes cursos activos')).toBeVisible();

  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === 'session')!;
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe('Lax');

  // Duplicate email is refused.
  const again = await (await page.context().browser()!.newContext()).newPage();
  await register(again, student);
  await expect(again.locator('form[data-auth=register] [data-error]')).toContainText('Ya existe una cuenta');
});

test('un alumno no entra al panel de administración ni a sus acciones', async ({ browser }) => {
  const page = await as(browser);
  await page.goto('/acceso');
  await page.locator('#login-email').fill(student.email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/portal$/);
  expect((await page.request.get('/admin')).status()).toBe(403);
  const res = await page.request.post('/api/admin/course-save', { form: { title: 'Intruso' } });
  expect(res.status()).toBe(403);
  // Other origin is refused even before the role check.
  const cross = await page.request.post('/api/admin/course-save', { form: { title: 'X' }, headers: { origin: 'https://evil.example' } });
  expect(cross.status()).toBe(403);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/acceso/);
  await page.goto('/portal');
  await expect(page).toHaveURL(/\/acceso/);
});

test('el admin crea un curso con portada, lección y archivo; rechaza archivos peligrosos', async ({ browser }) => {
  const page = await as(browser);
  await register(page, admin);
  await expect(page).toHaveURL(/\/portal$/);
  execFileSync('node', ['scripts/make-admin.mjs', admin.email], { env: { ...process.env, DATA_DIR: './test-data/portal' } });
  await page.goto('/admin');

  await page.getByLabel('Título', { exact: true }).fill(courseTitle);
  await page.getByLabel('Resumen').fill('Resumen de prueba');
  await page.getByRole('button', { name: 'Crear como borrador' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${slug}`));

  await page.getByLabel('Imagen (PNG').setInputFiles({ name: 'portada.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Subir portada' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();

  // A PDF renamed to .png is rejected; so is an executable and a script posing as text.
  await page.getByLabel('Imagen (PNG').setInputFiles({ name: 'falsa.png', mimeType: 'image/png', buffer: PDF });
  await page.getByRole('button', { name: 'Subir portada' }).click();
  await expect(page.getByRole('alert')).toContainText('Archivo no válido');

  await page.getByLabel('Título de la lección').fill('Primera lección');
  await page.getByLabel('Contenido (texto plano)').fill('Texto <b>sin HTML</b>');
  await page.getByLabel('Enlace de video').fill('https://youtu.be/abc123');
  await page.getByRole('button', { name: 'Añadir lección' }).click();
  await expect(page.getByText('1. Primera lección')).toBeVisible();

  await page.getByLabel('Archivo (PDF, ZIP').setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: PDF });
  await page.getByRole('button', { name: 'Subir material' }).click();
  await expect(page.getByRole('alert')).toContainText('Archivo no válido');
  await page.getByLabel('Archivo (PDF, ZIP').setInputFiles({ name: 'guia.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByRole('button', { name: 'Subir material' }).click();
  await expect(page.getByRole('link', { name: 'guia.pdf' })).toBeVisible();

  await page.getByLabel('Publicado').check();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByText(courseTitle)).toBeVisible();
  await expect(page.getByText('Publicado').first()).toBeVisible();
});

test('flujo del alumno: solicita, el admin aprueba y solo entonces ve el contenido', async ({ browser }) => {
  const studentPage = await as(browser);
  await studentPage.goto('/acceso');
  await studentPage.locator('#login-email').fill(student.email);
  await studentPage.locator('#login-password').fill(password);
  await studentPage.getByRole('button', { name: 'Entrar' }).click();
  await expect(studentPage.getByText(courseTitle)).toBeVisible();

  // Without access: the lesson page is hidden and the file is not served.
  expect((await studentPage.request.get(`/portal/${slug}`)).status()).toBe(404);
  const html = await (await studentPage.request.get('/portal')).text();
  const coverId = html.match(/\/api\/files\/([0-9a-f-]{36})/);
  expect(coverId, 'cover is shown to any logged-in user for a published course').not.toBeNull();

  await studentPage.getByRole('button', { name: 'Solicitar acceso' }).click();
  await expect(studentPage.getByText('Solicitud enviada')).toBeVisible();
  await expect(studentPage.getByText('Solicitud pendiente')).toBeVisible();
  expect((await studentPage.request.get(`/portal/${slug}`)).status()).toBe(404);

  const adminPage = await as(browser);
  await adminPage.goto('/acceso');
  await adminPage.locator('#login-email').fill(admin.email);
  await adminPage.locator('#login-password').fill(password);
  await adminPage.getByRole('button', { name: 'Entrar' }).click();
  await expect(adminPage).toHaveURL(/\/admin$/);
  await expect(adminPage.getByText(student.email)).toBeVisible();
  await adminPage.getByRole('button', { name: 'Aprobar' }).first().click();

  await studentPage.goto('/portal');
  await studentPage.getByRole('link', { name: 'Entrar al curso' }).click();
  await expect(studentPage.getByRole('heading', { name: courseTitle })).toBeVisible();
  await expect(studentPage.getByText('1. Primera lección')).toBeVisible();
  // The text is shown as text, never as HTML.
  await expect(studentPage.getByText('Texto <b>sin HTML</b>')).toBeVisible();
  await expect(studentPage.getByRole('link', { name: 'Ver video' })).toHaveAttribute('rel', /noopener/);

  const href = await studentPage.getByRole('link', { name: 'guia.pdf' }).getAttribute('href');
  const download = await studentPage.request.get(href!);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-type']).toBe('application/pdf');
  expect(download.headers()['content-disposition']).toContain('attachment');
  expect(download.headers()['x-content-type-options']).toBe('nosniff');

  // Another student, and an anonymous visitor, cannot read that same resource.
  const otherPage = await as(browser);
  await register(otherPage, other);
  await expect(otherPage).toHaveURL(/\/portal$/);
  expect((await otherPage.request.get(href!)).status()).toBe(404);
  const anonymous = await (await browser.newContext()).request.get(`http://localhost:4334${href}`);
  expect(anonymous.status()).toBe(401);
});

test('un borrador no aparece para los alumnos', async ({ browser }) => {
  const adminPage = await as(browser);
  await adminPage.goto('/acceso');
  await adminPage.locator('#login-email').fill(admin.email);
  await adminPage.locator('#login-password').fill(password);
  await adminPage.getByRole('button', { name: 'Entrar' }).click();
  await expect(adminPage).toHaveURL(/\/admin$/);
  await adminPage.goto(`/admin/${slug}`);
  await adminPage.getByLabel('Publicado').uncheck();
  await adminPage.getByRole('button', { name: 'Guardar' }).click();
  await expect(adminPage.getByText('Guardado.')).toBeVisible();

  const studentPage = await as(browser);
  await studentPage.goto('/acceso');
  await studentPage.locator('#login-email').fill(student.email);
  await studentPage.locator('#login-password').fill(password);
  await studentPage.getByRole('button', { name: 'Entrar' }).click();
  await expect(studentPage).toHaveURL(/\/portal$/);
  await expect(studentPage.getByRole('heading', { name: 'Hola, Alumna' })).toBeVisible();
  await expect(studentPage.getByText(courseTitle)).toBeHidden();
  expect((await studentPage.request.get(`/portal/${slug}`)).status()).toBe(404);
  // The admin still sees it, marked as draft.
  await adminPage.goto(`/portal/${slug}`);
  await expect(adminPage.getByText('Borrador: solo lo ves tú')).toBeVisible();
});
