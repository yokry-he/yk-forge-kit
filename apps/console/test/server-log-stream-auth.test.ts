import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { flushPromises } from '@vue/test-utils';
import { useDeployLogStream } from '../src/composables/useDeployLogStream';
import { useDomainLogStream } from '../src/composables/useDomainLogStream';
import { useRuntimeLogStream } from '../src/composables/useRuntimeLogStream';

const mode = vi.hoisted(() => ({ oidc: false }));
vi.mock('../src/auth/session', () => ({
  get oidcEnabled() { return mode.oidc; },
  getAccessToken: async () => mode.oidc ? 'test-token' : null,
}));
afterEach(() => { vi.unstubAllGlobals(); });

const streams = [
  ['deployments', useDeployLogStream],
  ['domain-operations', useDomainLogStream],
  ['runtime-log-sessions', useRuntimeLogStream],
] as const;

it.each(streams)('%s 本机免票续传，OIDC 每次连接先换票', async (resource, useStream) => {
  for (const oidc of [false, true]) {
    mode.oidc = oidc;
    const ticket = 'a'.repeat(43);
    const fetch = vi.fn(async () => Response.json({ ticket, expiresAt: '2035-01-15T00:00:00.000Z' }));
    const urls: string[] = [];
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('EventSource', class {
      constructor(url: string) { urls.push(url); }
      addEventListener() {}
      close() {}
    });
    const scope = effectScope();
    try {
      const stream = scope.run(() => useStream(ref('project'), ref('job')))!;
      await flushPromises();
      stream.lastSeq.value = 7;
      await stream.reconnect();
      const path = '/api/v1/projects/project/' + resource + '/job';
      const query = oidc ? '&ticket=' + ticket : '';
      expect(urls).toEqual([path + '/logs/stream?after=0' + query, path + '/logs/stream?after=7' + query]);
      expect(fetch).toHaveBeenCalledTimes(oidc ? 2 : 0);
      if (oidc) expect(fetch).toHaveBeenCalledWith(path + '/log-stream-ticket', expect.objectContaining({ method: 'POST' }));
    } finally { scope.stop(); await flushPromises(); }
  }
});
