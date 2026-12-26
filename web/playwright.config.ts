import { defineConfig, devices } from '@playwright/test';

/**
 * GitHub runners have no GPU, and WebGL computed by the CPU is about six times slower. There, every
 * spec runs with Phaser's Canvas renderer, and landing-exit also runs with WebGL. On a developer
 * machine every spec runs with WebGL. `CI=1 pnpm test:e2e` reproduces the CI run.
 */
const CANVAS = { name: 'canvas', use: { launchOptions: { args: ['--disable-3d-apis'] } } };
const WEBGL = { name: 'webgl', use: { channel: 'chromium' } };

/** The specs run against the production build, on a port of their own. */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  projects: process.env.CI ? [CANVAS, { ...WEBGL, testMatch: 'landing-exit.spec.ts' }] : [WEBGL],
  forbidOnly: !!process.env.CI,
  retries: 0, // a flaky test must be seen, not hidden
  workers: process.env.CI ? 2 : 3,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4199',
    viewport: { width: 1280, height: 720 }, // the game's own resolution: canvas pixels = page pixels
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'vite preview --host 127.0.0.1 --port 4199 --strictPort',
    url: 'http://127.0.0.1:4199/play/',
    reuseExistingServer: false,
  },
});
