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

const login = async (page: Page, who: { email: string }, pass = password) => {
  await page.goto('/acceso', { waitUntil: 'networkidle' });
  await page.locator('#login-email').fill(who.email);
  await page.locator('#login-password').fill(pass);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/(portal|admin)$/);
};

test('el menú muestra el círculo de perfil con la foto y el acceso al panel solo para el admin', async ({ browser }) => {
  const guest = await as(browser);
  await guest.goto('/');
  await expect(guest.getByRole('link', { name: 'Acceder', exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Menú de tu cuenta' })).toBeHidden();

  const page = await as(browser);
  await login(page, student);
  await page.goto('/');
  const circle = page.getByRole('button', { name: 'Menú de tu cuenta' });
  await expect(circle).toBeVisible();
  await expect(circle).toContainText('A'); // initial of "Alumna Prueba"
  await circle.click();
  await expect(page.getByRole('menuitem', { name: 'Mi portal' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Administrar cursos' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Mi portal' })).toBeHidden();
  await expect(circle).toBeFocused();

  // Change the picture from the profile page; the circle then shows it.
  await page.goto('/portal/perfil');
  await page.getByLabel('Imagen (PNG').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Subir foto' }).click();
  await expect(page.getByText('Guardado.')).toBeVisible();
  await expect(page.getByAltText('Tu foto de perfil')).toBeVisible();
  const bad = await page.request.post('/api/profile/avatar', {
    multipart: { file: { name: 'malo.png', mimeType: 'image/png', buffer: PDF } },
    maxRedirects: 0,
  });
  expect(bad.headers()['location']).toContain('error=imagen');
  expect((await page.request.get('/api/profile/avatar')).headers()['content-type']).toBe('image/png');
  await page.goto('/');
  await expect(page.locator('[data-account-img]')).toBeVisible();

  // Rename.
  await page.goto('/portal/perfil');
  await page.getByLabel('Nombre para mostrar').fill('Alumna Renombrada');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(page.getByText('Alumna Renombrada').first()).toBeVisible();

  // Remove the picture.
  await page.getByRole('button', { name: 'Quitar foto' }).click();
  expect((await page.request.get('/api/profile/avatar')).status()).toBe(404);

  const adminPage = await as(browser);
  await login(adminPage, admin);
  await adminPage.goto('/');
  await adminPage.getByRole('button', { name: 'Menú de tu cuenta' }).click();
  await expect(adminPage.getByRole('menuitem', { name: 'Administrar cursos' })).toBeVisible();
  await adminPage.getByRole('menuitem', { name: 'Administrar cursos' }).click();
  await expect(adminPage).toHaveURL(/\/admin$/);
  // Anonymous visitors cannot read someone's picture.
  const anon = await (await browser.newContext()).request.get('http://localhost:4334/api/profile/avatar');
  expect(anon.status()).toBe(401);
});

test('recuperar contraseña: respuesta igual exista o no la cuenta, enlace de un solo uso', async ({ browser }) => {
  const page = await as(browser);
  await page.goto('/acceso');
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page).toHaveURL(/\/recuperar$/);

  // Unknown account and known account get the same answer (here SMTP is not configured: same 503 for both).
  const unknown = await page.request.post('/api/auth/forgot', { data: { email: 'nadie@example.com' } });
  const known = await page.request.post('/api/auth/forgot', { data: { email: other.email } });
  expect(known.status()).toBe(unknown.status());
  expect(await known.json()).toEqual(await unknown.json());

  // Invalid or expired links are explained.
  await page.goto('/restablecer?token=inventado');
  await expect(page.getByRole('alert')).toContainText('no es válido o ya venció');

  // A real token (created straight in the test database, as the emailed link would carry it).
  const token = execFileSync(
    'node',
    ['-e', "import('./src/server/db.ts').then(async (d) => { const a = await import('./src/server/auth.ts'); const db = d.getDb(); const u = a.findUserByEmail(db, process.argv[1]); console.log(a.createResetToken(db, u.id)); })", other.email],
    { env: { ...process.env, DATA_DIR: './test-data/portal' }, encoding: 'utf8' },
  ).trim();
  await page.goto(`/restablecer?token=${token}`);
  await page.getByLabel('Contraseña nueva').fill('otra-clave-nueva-99');
  await page.getByLabel('Repite la contraseña').fill('no-coincide-99999');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('alert')).toContainText('no coinciden');
  await page.getByLabel('Repite la contraseña').fill('otra-clave-nueva-99');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page).toHaveURL(/\/acceso\?cambiada=1/);
  await expect(page.getByText('Contraseña cambiada')).toBeVisible();
  await page.waitForLoadState('networkidle');

  // The link works once; the old password no longer does; the new one does.
  const again = await page.request.post('/api/auth/reset', { data: { token, password: 'tercera-clave-123' } });
  expect(again.status()).toBe(400);
  await page.locator('#login-email').fill(other.email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert').first()).toContainText('incorrectos');
  await page.locator('#login-password').fill('otra-clave-nueva-99');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/portal$/);
});

test('el admin edita y reordena lecciones', async ({ browser }) => {
  const page = await as(browser);
  await login(page, admin);
  await page.goto(`/admin/${slug}`);
  await page.getByLabel('Título de la lección').fill('Segunda lección');
  await page.getByRole('button', { name: 'Añadir lección' }).click();
  await expect(page.getByText('2. Segunda lección')).toBeVisible();
  await page.getByRole('button', { name: 'Subir la lección 2' }).click();
  await expect(page.getByText('1. Segunda lección')).toBeVisible();
  await expect(page.getByText('2. Primera lección')).toBeVisible();
  await page.getByText('Editar lección').first().click();
  await page.getByLabel('Título', { exact: true }).nth(1).fill('Segunda editada');
  await page.getByRole('button', { name: 'Guardar lección' }).first().click();
  await expect(page.getByText('1. Segunda editada')).toBeVisible();
});

test('el inicio termina con la sección Cursos: filtro por área y «Mis cursos» solo con sesión', async ({ browser }) => {
  const guest = await as(browser);
  await guest.goto('/');
  const section = guest.locator('#cursos');
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('heading', { name: 'Aprende conmigo' })).toBeVisible();
  await expect(section.getByText('Beta · En construcción')).toBeVisible();
  const cards = section.locator('[data-preview-course]:visible');
  await expect(cards).toHaveCount(3);
  await expect(section.getByRole('button', { name: 'Mis cursos' })).toBeHidden();
  await section.getByRole('button', { name: 'Backend' }).click();
  await expect(cards).toHaveCount(2);
  await expect(section.getByRole('button', { name: 'Backend' })).toHaveAttribute('aria-pressed', 'true');
  await section.getByRole('button', { name: 'Últimos' }).click();
  await expect(cards).toHaveCount(3);
  await expect(section.getByRole('link', { name: 'Ver todos los cursos' })).toHaveAttribute('href', '/cursos');
  // It is the last block of the page content (just before the footer).
  expect(await guest.evaluate(() => document.querySelector('#cursos')!.nextElementSibling?.tagName)).not.toBe('SECTION');

  const page = await as(browser);
  await login(page, admin);
  await page.goto('/');
  const mine = page.locator('#cursos').getByRole('button', { name: 'Mis cursos' });
  await expect(mine).toBeVisible();
  await mine.click();
  await expect(page.getByText('Todavía no tienes cursos activos')).toBeVisible();
});
