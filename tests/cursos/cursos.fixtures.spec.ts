import { expect, test } from '@playwright/test';
import { EMAIL, FIXTURE, stubExternals, type Mode } from './helpers';

const CV = {
  '/': '/CV_Alexander_Polanco_Desarrollo_de_Software.pdf',
  '/frontend': '/CV_Alexander_Polanco_Desarrollo_de_Software_Frontend.pdf',
  '/automatizacion': '/CV_Alexander_Polanco_Analista_de_Desarrollo_y_Automatizacion.pdf',
} as const;
const AREA_OF = { '/': 'backend', '/frontend': 'frontend', '/automatizacion': 'automatizacion' } as const;

// Picks an option in the custom searchable select.
const pick = async (page: import('@playwright/test').Page, label: string, option: string) => {
  await page.getByRole('button', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('option', { name: option }).click();
};

const fillForm = async (page: import('@playwright/test').Page, formId: string) => {
  await page.locator(`#${formId}-name`).fill('Ana Pérez');
  await page.locator(`#${formId}-email`).fill('ana@example.com');
  await page.locator(`#${formId}-message`).fill('Hola, ¿cómo es el temario?');
};

test.describe('portada: consultoría y cursos', () => {
  for (const path of Object.keys(CV) as (keyof typeof CV)[]) {
    test(`${path}: solicitar consultoría preselecciona el área y conserva el CV`, async ({ page }) => {
      await stubExternals(page);
      await page.goto(path);
      const hero = page.locator('#hero');
      const request = hero.getByRole('link', { name: 'Solicitar consultoría' });
      await expect(request).toHaveAttribute('href', `/consultoria?area=${AREA_OF[path]}`);
      await expect(hero.getByRole('link', { name: /Descargar CV/ })).toHaveAttribute('href', CV[path]);
      await expect(hero.getByRole('link', { name: /Ver cursos/ })).toHaveAttribute('href', '/cursos');

      await request.click();
      await expect(page).toHaveURL(new RegExp(`/consultoria\\?area=${AREA_OF[path]}`));
      await expect(page.locator(`input[name="area"][value="${AREA_OF[path]}"]`)).toBeChecked();

      // Changing the topic keeps what was typed.
      await fillForm(page, 'consultoria');
      await page.getByText('Estoy aprendiendo C#', { exact: false }).click();
      await expect(page.locator('input[name="area"][value="mentoria"]')).toBeChecked();
      await expect(page.locator('#consultoria-name')).toHaveValue('Ana Pérez');
      await expect(page.locator('#consultoria-message')).toHaveValue('Hola, ¿cómo es el temario?');
    });
  }

  test('bloque "¿Qué quieres hacer?" va después de Focus y antes de Process', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/');
    const ids = await page.locator('main section[id]').evaluateAll((nodes) => nodes.map((n) => n.id));
    expect(ids.indexOf('intent')).toBe(ids.indexOf('focus') + 1);
    expect(ids.indexOf('process')).toBe(ids.indexOf('intent') + 1);
    const intent = page.locator('#intent');
    await expect(intent.getByRole('heading', { name: '¿Qué quieres hacer?' })).toBeVisible();
    await expect(intent.getByRole('link', { name: /Ver temario/ })).toHaveAttribute(
      'href',
      `/cursos/${FIXTURE.available.slug}`,
    );
    await expect(intent.getByRole('link', { name: /Contarme el caso/ })).toHaveAttribute('href', '/consultoria?area=backend');
  });
});

test.describe('catálogo', () => {
  test('lista solo cursos publicados y los filtros funcionan', async ({ page }) => {
    await stubExternals(page);
    const response = await page.goto('/cursos');
    expect(response?.status()).toBe(200);
    await expect(page.locator('[data-course]')).toHaveCount(3);
    await expect(page.getByText(FIXTURE.draftTitle)).toHaveCount(0);
    expect(await page.content()).not.toContain(FIXTURE.draftTitle);

    await pick(page, 'Área', 'Automatización e IA');
    await expect(page.locator('[data-course]:visible')).toHaveCount(1);
    await pick(page, 'Nivel', 'Avanzado');
    await expect(page.getByText('Ningún curso coincide con esos filtros.')).toBeVisible();
    await page.getByRole('button', { name: 'Restablecer filtros' }).last().click();
    await expect(page.locator('[data-course]:visible')).toHaveCount(3);
  });

  test('el select personalizado busca sin acentos, se usa con teclado y muestra el valor', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/cursos');
    const trigger = page.getByRole('button', { name: /^Área/ });
    await expect(trigger).toContainText('Todas');
    await trigger.click();
    const search = page.getByRole('combobox', { name: 'Buscar en área' });
    await expect(search).toBeFocused();
    await expect(page.getByRole('option')).toHaveCount(3); // Todas + Automatización e IA + Backend

    // Search ignores accents and case.
    await search.fill('AUTOMATIZ');
    await expect(page.getByRole('option', { name: 'Automatización e IA' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Backend' })).toBeHidden();
    await search.fill('zzz');
    await expect(page.locator('[data-ss-empty]:visible')).toHaveText('Sin resultados');

    // Keyboard: type, arrow, Enter selects and returns focus to the trigger.
    await search.fill('');
    await search.press('ArrowDown');
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(trigger).toContainText('Backend');
    await expect(trigger).toBeFocused();
    await expect(page.locator('[data-course]:visible')).toHaveCount(2);
    await expect(page).toHaveURL(/area=backend/);

    // Escape closes without changing the value.
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(search).toBeHidden();
    await expect(trigger).toContainText('Backend');

    // Reset brings the control back to "Todas".
    await page.getByRole('button', { name: 'Restablecer filtros' }).first().click();
    await expect(trigger).toContainText('Todas');
    await expect(page.locator('[data-course]:visible')).toHaveCount(3);
  });

  test('la etiqueta Beta avisa que el portal viene más adelante', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/cursos');
    await expect(page.getByText('Beta · En construcción')).toBeVisible();
    await expect(page.getByText('El portal de cursos (cuentas, aula y panel) está en beta y sigue en desarrollo')).toBeVisible();
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await expect(page.getByText('Beta · En construcción')).toBeVisible();
  });

  test('parámetros no válidos se ignoran', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/cursos?area=hack&level=%3Cscript%3E');
    await expect(page.locator('[data-course]:visible')).toHaveCount(3);
    await page.goto('/cursos?area=backend');
    await expect(page.locator('[data-course]:visible')).toHaveCount(2);
  });

  test('sin JavaScript el catálogo completo sigue visible', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: 'http://localhost:4331' });
    const page = await context.newPage();
    await page.goto('/cursos');
    await expect(page.locator('[data-course]:visible')).toHaveCount(3);
    await expect(page.getByRole('link', { name: /Ver temario/ }).first()).toBeVisible();
    await context.close();
  });

  test('un borrador y una URL desconocida devuelven 404', async ({ page }) => {
    await stubExternals(page);
    expect((await page.goto('/cursos/borrador-oculto'))?.status()).toBe(404);
    expect((await page.goto('/cursos/no-existe'))?.status()).toBe(404);
  });
});

test.describe('ficha de curso', () => {
  test('disponible: asunto con C# y tildes, URL canónica y correo de respuesta', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://apolanco.com/cursos/${FIXTURE.available.slug}`,
    );
    await expect(page.getByRole('heading', { level: 1, name: FIXTURE.available.title })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Preguntar por este curso' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Temario' })).toBeVisible();
    await expect(page.getByText('$49.00').or(page.getByText(/49/)).first()).toBeVisible();

    await fillForm(page, 'curso');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió. Te responderé por correo' })).toBeVisible();

    expect(calls).toHaveLength(1);
    const params = calls[0];
    expect(params.subject).toBe('[Curso] Backend con C# y .NET desde cero');
    expect(params.email).toBe('ana@example.com');
    expect(params.name).toBe('Ana Pérez');
    expect(params.message).toContain(`Origen: https://apolanco.com/cursos/${FIXTURE.available.slug}\n`);
    expect(params.message).toContain('Curso: Backend con C# y .NET desde cero');
    expect(params.message).toContain('Hola, ¿cómo es el temario?');
    expect(Object.keys(params).sort()).toEqual(['email', 'message', 'name', 'subject']);
  });

  test('próxima edición y cerrado', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.upcoming.slug}`);
    await expect(page.getByRole('link', { name: 'Consultar próxima edición' })).toBeVisible();
    await expect(page.getByText('15 de marzo de 2027')).toBeVisible();
    await fillForm(page, 'curso');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls[0].subject).toBe('[Próxima edición] Automatización con n8n e IA');

    await page.goto(`/cursos/${FIXTURE.closed.slug}`);
    await expect(page.getByRole('link', { name: 'Preguntar por alternativas' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Explorar el catálogo' })).toHaveAttribute('href', '/cursos');
    const learn = page.getByRole('link', { name: 'Ir al curso' });
    await expect(learn).toHaveAttribute('href', 'https://example.com/aula');
    await expect(learn).toHaveAttribute('rel', /noopener/);
    // No price was given: nothing is shown, and certainly not "Gratis".
    await expect(page.getByText('Gratis')).toHaveCount(0);
    await expect(page.getByText('Precio')).toHaveCount(0);
  });

  test('mailto con asunto codificado y sin datos del visitante', async ({ page }) => {
    await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await page.locator('#curso-name').fill('Ana Pérez');
    const href = await page.getByRole('link', { name: 'Abrir mi aplicación de correo' }).getAttribute('href');
    expect(href).toBe(`mailto:${EMAIL}?subject=%5BCurso%5D%20Backend%20con%20C%23%20y%20.NET%20desde%20cero`);
    await expect(page.locator('code', { hasText: EMAIL })).toBeVisible();
  });

  test('la barra flotante lleva al formulario y enfoca el primer campo pendiente', async ({ page }) => {
    await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await page.getByRole('link', { name: 'Escríbeme por correo' }).click();
    await expect(page.locator('#curso-name')).toBeFocused();
    await page.locator('#curso-name').fill('Ana');
    await page.locator('#curso-email').fill('');
    await page.getByRole('link', { name: 'Preguntar por este curso' }).click();
    await expect(page.locator('#curso-email')).toBeFocused();
  });
});

test.describe('envío por correo', () => {
  test('doble clic envía una sola vez', async ({ page }) => {
    const { calls } = await stubExternals(page, { mode: 'slow' });
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await fillForm(page, 'curso');
    const button = page.getByRole('button', { name: 'Enviar consulta por correo' });
    await button.dblclick();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls).toHaveLength(1);
  });

  test('un error conserva el texto, muestra alternativas y permite reintentar', async ({ page }) => {
    const state: { mode: Mode } = { mode: 'fail' };
    const { calls } = await stubExternals(page, state);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await fillForm(page, 'curso');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'No pude enviar tu consulta' })).toBeVisible();
    await expect(page.locator('#curso-message')).toHaveValue('Hola, ¿cómo es el temario?');
    await expect(page.locator('#curso-email')).toHaveValue('ana@example.com');
    await expect(page.locator('[data-part="fallback"]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir mi aplicación de correo' })).toBeVisible();

    state.mode = 'ok';
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls).toHaveLength(2);
    await expect(page.locator('#curso-message')).toHaveValue('');
  });

  test('validación con errores asociados y sin envío', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await page.locator('#curso-email').fill('no-es-correo');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.locator('#curso-name')).toBeFocused();
    await expect(page.locator('#curso-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#curso-name-error')).toHaveText('Escribe tu nombre.');
    await expect(page.locator('#curso-email-error')).toContainText('correo válido');
    await expect(page.locator('#curso-message-error')).toHaveText('Cuéntame qué necesitas.');
    expect(calls).toHaveLength(0);
  });

  test('el campo trampa no envía nada', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    await fillForm(page, 'curso');
    await page.locator('input[name="website"]').evaluate((el: HTMLInputElement) => (el.value = 'spam'));
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await page.waitForTimeout(300);
    expect(calls).toHaveLength(0);
  });

  test('contacto general: asunto editable', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto('/');
    const subject = page.locator('#contact-subject');
    await expect(subject).toHaveValue('[Contacto] Consulta general');
    await fillForm(page, 'contact');
    await subject.fill('[Contacto] Otra cosa');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls[0].subject).toBe('[Contacto] Otra cosa');
    expect(calls[0].message).toContain('Origen: https://apolanco.com\n');
    await expect(subject).toHaveValue('[Contacto] Consulta general');
  });
});

test.describe('/consultoria', () => {
  test('el parámetro area solo preselecciona un valor válido', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/consultoria?area=admin');
    await expect(page.locator('input[name="area"]:checked')).toHaveCount(0);
    await page.goto('/consultoria?area=backend');
    await expect(page.locator('input[name="area"][value="backend"]')).toBeChecked();
    await expect(page.locator('[data-area-panel="backend"]')).toBeVisible();
    await expect(page.locator('[data-area-panel="frontend"]')).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cuéntame qué quieres resolver');
  });

  test('"Escríbeme por correo" enfoca el primer campo pendiente y el asunto sigue al tema', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto('/consultoria?area=mentoria');
    await page.getByRole('link', { name: 'Escríbeme por correo' }).first().click();
    await expect(page.locator('#consultoria-name')).toBeFocused();
    await expect(page.getByText('Recibirás mi respuesta en el correo que indiques')).toBeVisible();
    await expect(page.locator('#consultoria-context')).toHaveText('Mentoría técnica: Mentoría técnica');
    await page.locator('input[name="area"][value="backend"]').check({ force: true });
    await expect(page.locator('#consultoria-context')).toHaveText('Consultoría: Backend e integraciones');
    await expect(page.getByRole('link', { name: 'Abrir mi aplicación de correo' })).toHaveAttribute(
      'href',
      `mailto:${EMAIL}?subject=%5BConsultor%C3%ADa%5D%20Integraci%C3%B3n%20de%20sistemas`,
    );
    await page.locator('input[name="area"][value="mentoria"]').check({ force: true });
    await fillForm(page, 'consultoria');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls[0].subject).toBe('[Mentoría] Revisión de código');
    expect(calls[0].message).toContain('Especialidad: Mentoría técnica');
    expect(calls[0].message).toContain('Origen: https://apolanco.com/consultoria\n');
  });

  test('sin tema elegido el envío pide elegir uno', async ({ page }) => {
    const { calls } = await stubExternals(page);
    await page.goto('/consultoria');
    await fillForm(page, 'consultoria');
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByText('Elige un tema para poder continuar.')).toBeVisible();
    expect(calls).toHaveLength(0);
    await page.locator('input[name="area"][value="automatizacion"]').check({ force: true });
    await page.getByRole('button', { name: 'Enviar consulta por correo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tu consulta se envió' })).toBeVisible();
    expect(calls[0].subject).toBe('[Consultoría] Automatización e IA');
  });
});

test.describe('navegación, pie y chats', () => {
  test('menú de escritorio, estado activo y enlaces del pie', async ({ page }) => {
    await stubExternals(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/cursos/${FIXTURE.available.slug}`);
    const nav = page.getByRole('navigation', { name: 'Principal', exact: true });
    await expect(nav.getByRole('link')).toHaveText(['Inicio', 'Proyectos', /Cursos\s*Beta/, 'Consultoría', 'Sobre mí', 'Blog', 'Contacto']);
    await expect(nav.getByRole('link', { name: 'Cursos' })).toHaveAttribute('aria-current', 'page');

    const footer = page.locator('footer');
    await expect(footer.getByRole('link', { name: 'Consultoría Tech' })).toHaveAttribute('href', '/consultoria');
    await expect(footer.getByRole('link', { name: 'Mentoría' })).toHaveAttribute('href', '/consultoria?area=mentoria');
    await expect(footer.getByRole('link', { name: 'Cursos' })).toHaveAttribute('href', '/cursos');
    for (const [name, anchor] of [['Habilidades', '#skills'], ['Aportes', '#focus'], ['Flujo', '#process']]) {
      await expect(footer.getByRole('link', { name })).toHaveAttribute('href', `/${anchor}`);
    }

    // Contacto works from any route.
    await nav.getByRole('link', { name: 'Contacto' }).click();
    await expect(page).toHaveURL(/\/#contact$/);
  });

  test('las anclas por perfil se conservan', async ({ page }) => {
    await stubExternals(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/frontend');
    await page.getByRole('navigation', { name: 'Principal', exact: true }).getByRole('link', { name: 'Proyectos' }).click();
    await expect(page).toHaveURL(/\/frontend$/); // same document: handled in place
    await expect(page.locator('#projects')).toBeInViewport();
    await expect(page.locator('footer').getByRole('link', { name: 'Flujo' })).toHaveAttribute('href', '/frontend#process');
  });

  test('menú móvil: abrir, Escape, foco, enlace y botón Atrás', async ({ page }) => {
    await stubExternals(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/cursos');
    const toggle = page.getByRole('button', { name: 'Abrir menú' });
    await toggle.click();
    const menu = page.locator('#mobile-menu');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
    await expect(menu.getByRole('link', { name: 'Asistente IA' })).toHaveAttribute('href', '/chat');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();

    await toggle.click();
    await menu.getByRole('link', { name: 'Consultoría' }).click();
    await expect(page).toHaveURL(/\/consultoria$/);
    await expect(menu).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/cursos$/);
    await expect(menu).toBeHidden();
    await expect(page.locator('#site-header a.mobile-link[aria-current="page"]')).toHaveText(/Cursos\s*Beta/);
  });

  test('barra flotante: en escritorio con ambos chats y en móvil solo el sobre', async ({ page }) => {
    await stubExternals(page); // Tawk.to is blocked: the page and the form keep working.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const dock = page.getByRole('group', { name: 'Formas de contacto' });
    await expect(dock.getByRole('link', { name: 'Escríbeme por correo' })).toHaveAttribute('href', '/#contact');
    await expect(dock.getByRole('link', { name: /Asistente IA/ })).toHaveAttribute('href', '/chat');

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.reload();
      const mail = dock.getByRole('link', { name: 'Escríbeme por correo' });
      const box = await mail.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await expect(dock.getByRole('link', { name: /Asistente IA/ })).toBeHidden();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });

  test('la barra se aparta mientras el formulario está en pantalla', async ({ page }) => {
    await stubExternals(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/consultoria');
    const dock = page.locator('#inquiry-dock');
    await page.locator('#consultoria-form').scrollIntoViewIfNeeded();
    await expect(dock).toHaveAttribute('data-hidden', 'true');
    await expect(dock).toHaveJSProperty('inert', true);
  });

  test('/chat enlaza al correo sin transferir la conversación', async ({ page }) => {
    await stubExternals(page);
    await page.goto('/chat');
    const link = page.getByRole('link', { name: 'Escribir a Alexander por correo' });
    await expect(link).toHaveAttribute('href', '/consultoria');
    await expect(page.locator('#chat-input')).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/consultoria$/);
  });
});

test.describe('capturas', () => {
  const pages = ['/', '/cursos', `/cursos/${FIXTURE.available.slug}`, '/consultoria'];
  for (const width of [1440, 390, 320]) {
    test(`capturas a ${width}px`, async ({ page }) => {
      await stubExternals(page);
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 780 });
      for (const path of pages) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const name = path === '/' ? 'inicio' : path.replace(/^\//, '').replace(/\//g, '_');
        await page.screenshot({ path: `docs/capturas/${name}-${width}.png`, fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} @${width}`).toBeLessThanOrEqual(0);
      }
    });
  }
});
