import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeDeploySource, applyDeployRecommendation, executeHostSetup, getHostSetupJob, listHostSetupLogs,
  getDeployTimeoutDefaults, listDeployReleases, planHostSetup, preflightDeployTarget } from '../src/api/deploys';
vi.mock('../src/auth/session', () => ({ getAccessToken: vi.fn(async () => 'fixture') }));
afterEach(() => vi.unstubAllGlobals());

describe('部署目标 HTTP 客户端', () => {
  it('按项目读取部署默认值，拒绝超出契约范围的响应', async () => {
    const defaults = { upload: 300, build: 2100, pull: 600, start: 120, health: 120 };
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => defaults })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...defaults, build: 99999 }) });
    vi.stubGlobal('fetch', fetch);
    await expect(getDeployTimeoutDefaults('project')).resolves.toEqual(defaults);
    expect(fetch.mock.calls[0]![0]).toBe('/api/v1/projects/project/deploy-timeout-defaults');
    await expect(getDeployTimeoutDefaults('project')).rejects.toThrow();
  });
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

it('识别和应用只提交构建标识，准备环境仅提交确认凭证与镜像，并按序号读取日志', async () => {
  const id = '11111111-1111-4111-8111-111111111111', now = '2026-11-20T00:00:00Z';
  const analysis = {
    detection: { frameworks: ['vue'], packageManager: 'npm', mode: 'static', services: [], confidence: 1,
      reasons: ['framework_vue'], files: { dockerfile: null, compose: null, staticDir: 'dist' } },
    preview: { mode: 'static', files: [], config: {} },
  };
  const target = { id, projectId: id, kind: 'ssh', proxyListen: null, name: '测试主机', host: 'example.com', port: 22,
    username: 'deploy', createdBy: id, createdAt: now, updatedAt: now };
  const plan = { distro: 'ubuntu', mirror: 'ustc', requiresSudo: true, steps: [], planToken: id,
    coexistence: { port80InUse: true, nginxKind: 'system', port80Owner: 'caddy', suggestedProxyListen: '[::1]:18090',
      reverseProxySnippet: 'proxy_pass http://[::1]:18090;' } };
  const job = { id, projectId: id, deployTargetId: id, status: 'pending', createdAt: now, startedAt: null, finishedAt: null };
  const fetch = vi.fn();
  for (const data of [analysis, target, plan, job, job, []]) fetch.mockResolvedValueOnce({ ok: true, json: async () => data });
  vi.stubGlobal('fetch', fetch);
  await analyzeDeploySource(id, id);
  await applyDeployRecommendation(id, id, id);
  await expect(planHostSetup(id, id, 'ustc')).resolves.toEqual(plan);
  await executeHostSetup(id, id, 'ustc', id);
  await getHostSetupJob(id, id);
  await listHostSetupLogs(id, id, 18);
  const base = '/api/v1/projects/' + id;
  expect(fetch.mock.calls.map(([url, init]) => [url.slice(base.length), init.method ?? 'GET', init.body && JSON.parse(init.body)])).toEqual([
    ['/deployments/analyze', 'POST', { buildId: id }],
    ['/deploy-targets/' + id + '/apply-recommendation', 'POST', { buildId: id }],
    ['/deploy-targets/' + id + '/setup/plan', 'POST', { mirror: 'ustc' }],
    ['/deploy-targets/' + id + '/setup', 'POST', { mirror: 'ustc', planToken: id, confirmed: true }],
    ['/host-setup-jobs/' + id, 'GET', undefined],
    ['/host-setup-jobs/' + id + '/logs?seq=18', 'GET', undefined],
  ]);
  for (const [url, init] of fetch.mock.calls) {
    expect(url.startsWith(base)).toBe(true);
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer fixture');
  }
});
