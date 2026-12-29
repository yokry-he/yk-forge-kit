import { afterEach, describe, expect, it, vi } from 'vitest';
import { listDeployReleases, preflightDeployTarget } from '../src/api/deploys';
vi.mock('../src/auth/session', () => ({ getAccessToken: vi.fn(async () => 'fixture') }));
afterEach(() => vi.unstubAllGlobals());

describe('部署目标 HTTP 客户端', () => {
  it('复用认证，按目标读取保留版本并发送空预检请求', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: false, errors: ['preflight_disk'] }) });
    vi.stubGlobal('fetch', fetch);
    await expect(listDeployReleases('project', 'target')).resolves.toEqual([]);
    await expect(preflightDeployTarget('project', 'target')).resolves.toEqual({ ok: false, errors: ['preflight_disk'] });
    expect(fetch.mock.calls[0]![0]).toBe('/api/v1/projects/project/deploy-targets/target/releases');
    expect(fetch.mock.calls[1]![0]).toBe('/api/v1/projects/project/deploy-targets/target/preflight');
    expect(fetch.mock.calls[1]![1]).toMatchObject({ method: 'POST', body: '{}' });
    for (const [, init] of fetch.mock.calls) expect(new Headers(init.headers).get('authorization')).toBe('Bearer fixture');
  });
  it('拒绝包含原始远端内容或成功标识与错误不一致的响应', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: false, errors: ['raw ssh output'] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, errors: ['preflight_disk'] }) }));
    await expect(preflightDeployTarget('project', 'target')).rejects.toThrow();
    await expect(preflightDeployTarget('project', 'target')).rejects.toThrow();
  });
});
