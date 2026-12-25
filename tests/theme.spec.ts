import { test, expect } from '@playwright/test';

// Run against a local server: BASE_URL=http://localhost:4321 npx playwright test tests/theme.spec.ts
const htmlClass = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.className);

test.describe('Theme (dark / light)', () => {
  test('follows a light device preference by default', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    const page = await context.newPage();
    await page.goto('/404');
    expect(await htmlClass(page)).toContain('light');
    await context.close();
  });

  test('follows a dark device preference by default', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/404');
    expect(await htmlClass(page)).toContain('dark');
    expect(await htmlClass(page)).not.toContain('light');
    await context.close();
  });

  test('toggle switches the theme and the choice survives a reload', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/404');

    const toggle = page.locator('[data-theme-toggle]').first();
    await expect(toggle).toHaveAttribute('aria-label', 'Cambiar a modo claro');
    await toggle.click();
    expect(await htmlClass(page)).toContain('light');
    await expect(toggle).toHaveAttribute('aria-label', 'Cambiar a modo oscuro');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    expect(await htmlClass(page)).toContain('light');

    await toggle.click();
    await page.reload();
    expect(await htmlClass(page)).toContain('dark');
    await context.close();
  });

  test('an explicit choice wins over the device preference', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await page.goto('/404');
    expect(await htmlClass(page)).toContain('dark');
    await context.close();
  });

  test('theme is applied before first paint (no flash)', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    const page = await context.newPage();
    await page.goto('/404', { waitUntil: 'commit' });
    // The inline script runs while the <head> is parsed, long before DOMContentLoaded.
    await page.waitForFunction(() => document.documentElement.classList.contains('light'));
    await context.close();
  });
});
