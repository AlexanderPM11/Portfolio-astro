import { defineConfig, devices } from '@playwright/test';

// Courses and consulting flows against a local dev server with fixture courses.
// Every external service is intercepted in the tests; nothing real is sent.
// The real-content checks live in playwright.cursos-real.config.ts: two dev servers cannot run
// at once because they share the generated .astro content modules.
const BASE = 'http://localhost:4331';

export default defineConfig({
  testDir: './tests/cursos',
  testMatch: /.*\.fixtures\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: BASE, trace: 'retain-on-failure' },
  webServer: {
    command: 'node tests/cursos/dev-fixtures.mjs',
    url: BASE,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
