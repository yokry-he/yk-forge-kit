import type { Reporter, TestCase, TestResult, TestError, FullResult, FullConfig, Suite } from '@playwright/test/reporter';
import { redact } from './redact';

export default class SafeReporter implements Reporter {
  onBegin(_config: FullConfig, suite: Suite): void {
    console.log(`E2E: ${suite.allTests().length} tests (Chromium)`);
  }
  onTestEnd(test: TestCase, result: TestResult): void {
    console.log(`${result.status}: ${test.title}`);
    for (const error of result.errors) console.error(redact(error.message ?? 'E2E assertion failed'));
  }
  onError(error: TestError): void { console.error(redact(error.message ?? 'E2E runner failed')); }
  onEnd(result: FullResult): void { console.log(`E2E: ${result.status}`); }
  // Browser/child stdout is intentionally not forwarded; it may contain bearer URLs.
  printsToStdio(): boolean { return true; }
}
