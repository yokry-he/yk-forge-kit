import { defineConfig } from '@playwright/test';

// The automatic failure ARIA snapshot can include the preview credential field.
// Use our masked screenshots instead (also when recording is disabled).
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: '../test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 360_000,
  globalTimeout: 540_000,
  expect: { timeout: 20_000 },
  reporter: [['./reporter.ts']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    // No traces: console/error/action events can expose SSE tickets and preview
    // credentials even with snapshots disabled. fixtures.ts only saves masked screenshots.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    launchOptions: {
      args: ['--host-resolver-rules=MAP *.preview.localhost 127.0.0.1, MAP preview.localhost 127.0.0.1', '--no-proxy-server'],
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
