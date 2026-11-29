import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';

// CI-only readiness probe. Default `pnpm e2e` never starts or reconfigures services.
const directory = process.env.E2E_STACK_DIR;
if (!directory) throw new Error('E2E_STACK_DIR is required');
const probes = [
  ['api', 'http://127.0.0.1:3001/api/v1/health', 200],
  ['console', 'http://127.0.0.1:5173/auth/login', 200],
  // Base host has no bearer label: the real preview router must return 404.
  ['preview', 'http://127.0.0.1:3002/', 404],
];
const ready = new Set();
const deadline = Date.now() + 120_000;
while (Date.now() < deadline) {
  for (const [name, url, status] of probes) {
    if (ready.has(name)) continue;
    try {
      const response = await fetch(url, { headers: name === 'preview' ? { Host: 'preview.localhost:3002' } : {},
        signal: AbortSignal.timeout(2000) });
      if (response.status === status) ready.add(name);
      await response.body?.cancel();
    } catch { /* Retry until the finite startup deadline. */ }
  }
  const worker = await readFile(`${directory}/worker.log`, 'utf8').catch(() => '');
  if (worker.split('\n').some(line => {
    try { const event = JSON.parse(line); return event.event === 'worker_ready' && event.runner === 'docker'; }
    catch { return false; }
  })) ready.add('worker');
  const pids = (await readFile(`${directory}/pids`, 'utf8')).trim().split(/\s+/).map(Number);
  for (const pid of pids) {
    try { process.kill(pid, 0); }
    catch { throw new Error('An E2E stack process exited before readiness; inspect private runner logs.'); }
  }
  if (ready.size === 4) { console.log('E2E API, console, preview and Docker worker ready.'); process.exit(0); }
  await setTimeout(500);
}
throw new Error(`E2E stack readiness timed out: ${['api', 'console', 'preview', 'worker'].filter(name => !ready.has(name)).join(', ')}`);
