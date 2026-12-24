import { defineConfig, devices } from '@playwright/test';

// Same flows with no published course: the empty catalog and the topic suggestion.
const BASE = 'http://localhost:4333';

export default defineConfig({
  testDir: './tests/cursos',
  testMatch: /.*\.empty\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: BASE, trace: 'retain-on-failure' },
  webServer: {
    command: 'node tests/cursos/dev-fixtures.mjs empty 4333',
    url: BASE,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
