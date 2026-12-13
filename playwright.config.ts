import { defineConfig, devices } from '@playwright/test';

// E2E runs against the production build (vite preview) inside an emulated
// Android phone. Pixel 7 ≈ Galaxy S21 class; the perf spec throttles CPU itself.
// A second tiny server mounts dist/ at /preview/ for the preview-namespace and
// offline specs (the service worker is registered only outside the dev channel).
export default defineConfig({
  testDir: 'tests/e2e',
  // keep test-results/screens/ (the screenshot review set) out of Playwright's per-run cleanup
  outputDir: 'test-results/.artifacts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173/',
    locale: 'he-IL',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      // --bypass-lock: another vite preview of this project may already be running.
      command: 'npx vite preview --bypass-lock --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173/',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'node tests/e2e/serve-preview.mjs 4175',
      url: 'http://127.0.0.1:4175/preview/',
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
