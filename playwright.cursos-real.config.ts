import { defineConfig, devices } from '@playwright/test';

// Same flows against the real content (the three course ideas are drafts, so nothing is published).
const BASE = 'http://localhost:4332';

export default defineConfig({
  testDir: './tests/cursos',
  testMatch: /.*\.real\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: BASE, trace: 'retain-on-failure' },
  webServer: {
    command: 'npx astro dev --port 4332',
    url: BASE,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
