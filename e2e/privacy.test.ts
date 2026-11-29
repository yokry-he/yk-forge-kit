import { test, expect } from '@playwright/test';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { redact } from './redact';
import SafeReporter from './reporter';

test('query and JSON credential fields are redacted', () => {
  const sentinel = 'B28_FAKE_CREDENTIAL_SENTINEL';
  for (const field of ['ticket', 'stream_ticket', 'token', 'access_token', 'accessToken', 'refresh_token',
    'id_token', 'preview_token', 'api_key', 'client_secret', 'password', 'authorization', 'code',
    'session_state', 'signature', 'sig', 'previewUrl', 't%69cket']) {
    const query = redact(`/logs/stream?build=public&${field}=${sentinel}&after=42#access_token=${sentinel}`);
    const json = redact(JSON.stringify({ [field]: sentinel, status: 'failed' }));
    // Boolean assertions avoid printing the input credential when a regression occurs.
    expect(query.includes(sentinel), `query field ${field}`).toBe(false);
    expect(json.includes(sentinel), `JSON field ${field}`).toBe(false);
    expect(query).toContain('build=public&');
    expect(query).toContain('&after=42');
    expect(json).toContain('"status":"failed"');
  }
});

test('failed SSE console locations and action errors do not leak into reporter output', () => {
  const sentinel = 'B28_FAKE_SSE_SENTINEL';
  const url = `/api/v1/builds/example/logs/stream?after=0&ticket=${sentinel}&access_token=${sentinel}`;
  const message = JSON.stringify({ type: 'console', text: 'Failed to load resource', location: { url } });
  const error = { message: `${message}\npage.goto: net::ERR_FAILED at ${url}` };
  const lines: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  try {
    console.log = (line: string) => { lines.push(line); };
    console.error = (line: string) => { lines.push(line); };
    const reporter = new SafeReporter();
    reporter.onTestEnd({ title: 'SSE failure' } as TestCase, { status: 'failed', errors: [error] } as TestResult);
    reporter.onError(error);
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  expect(lines).toHaveLength(3);
  expect(lines.join('\n').includes(sentinel)).toBe(false);
  expect(lines[1]).toContain('ticket=[redacted]');
  expect(lines[2]).toContain('access_token=[redacted]');
});
