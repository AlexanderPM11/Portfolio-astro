import { defineConfig, devices } from '@playwright/test';

// Portal e2e: a throwaway DATA_DIR so accounts and uploads never touch real data.
const BASE = 'http://localhost:4334';

export default defineConfig({
  testDir: './tests/portal',
  fullyParallel: false,
  workers: 1,
  // The home page queries WordPress on every dev render, so tests that visit it are slow.
  timeout: 240_000,
  // The dev server compiles each page on first visit (several seconds).
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: BASE, trace: 'retain-on-failure' },
  webServer: {
    command: 'npx astro dev --port 4334',
    url: BASE,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATA_DIR: './test-data/portal' },
  },
});
