import { defineConfig } from '@playwright/test';
import config from './playwright.config';

// Unit regressions run without the application stack or browser credentials.
export default defineConfig(config, {
  testMatch: '**/privacy.test.ts',
  outputDir: '../test-results/privacy',
});
