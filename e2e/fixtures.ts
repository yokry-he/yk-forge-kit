import { rm } from 'node:fs/promises';
import { test as base, expect, type Page } from '@playwright/test';
import { bootstrapUser, login, type TestUser } from './auth';

interface ConsoleSession {
  page: Page;
  /** Stop recording before creating bearer preview URLs; preserve the preceding UI trace. */
  stopTrace(): Promise<void>;
  appErrors: string[];
}

export const test = base.extend<{ consoleSession: ConsoleSession }, { testUser: TestUser }>({
  testUser: [async ({}, use) => {
    const user = await bootstrapUser();
    try { await use(user); } finally { await user.dispose(); }
  }, { scope: 'worker' }],
  consoleSession: async ({ browser, baseURL, testUser }, use, testInfo) => {
    if (!baseURL) throw new Error('E2E_BASE_URL 未配置。');
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
    context.setDefaultTimeout(20_000);
    context.setDefaultNavigationTimeout(30_000);
    const page = await context.newPage();
    const appErrors: string[] = [];
    // Count errors without retaining potentially sensitive exception text or URLs.
    page.on('pageerror', () => appErrors.push('app exception'));
    page.on('response', response => {
      if (new URL(response.url()).pathname.startsWith('/api/') && response.status() >= 500) appErrors.push('API server error');
    });
    page.on('console', message => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // Browser transport noise is not an application exception; pageerror still fails.
      if (/^Failed to load resource:|^\[vite\].*(?:connect|WebSocket)/i.test(text)) return;
      appErrors.push('console error');
    });
    let tracing = false;
    const tracePath = testInfo.outputPath('console-trace.zip');
    const stopTrace = async () => {
      if (!tracing) return;
      tracing = false;
      await context.tracing.stop({ path: tracePath });
    };
    try {
      await login(page, testUser, baseURL);
      // snapshots:false also disables HAR/network recording. No access tokens, storage,
      // login form values or preview URLs are recorded; sources are not embedded.
      await context.tracing.start({ screenshots: true, snapshots: false, sources: false });
      tracing = true;
      await use({ page, stopTrace, appErrors });
    } finally {
      await stopTrace();
      if (testInfo.status !== testInfo.expectedStatus) {
        // Login/preview credential fields must never appear in failure screenshots.
        try {
          await page.screenshot({ path: testInfo.outputPath('console-failure.png'), fullPage: true,
            mask: [page.locator('input, textarea, .created-url-block, #kc-form-login')] });
        } catch { console.error('E2E 失败截图不可用。'); }
      } else await rm(tracePath, { force: true });
      await context.close();
    }
  },
});

export { expect };
