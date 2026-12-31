import { describe, expect, it } from 'vitest';
import { CHINA_DEPLOY_MIRRORS, DEPLOY_TIMEOUT_DEFAULTS, DEPLOY_TIMEOUT_LIMITS, DeployMirrorsSchema,
  DeployTargetUpdateSchema, resolveDeployTimeouts } from '../src';

describe('动态部署参数', () => {
  it('逐字段覆盖并拒绝无效的环境变量和目标配置', () => {
    expect(resolveDeployTimeouts(null)).toEqual(DEPLOY_TIMEOUT_DEFAULTS);
    expect(resolveDeployTimeouts({ build: 70 }, { DEPLOY_BUILD_TIMEOUT_SECONDS: '60', DEPLOY_START_TIMEOUT_SECONDS: '10' }))
      .toEqual({ ...DEPLOY_TIMEOUT_DEFAULTS, build: 70, start: 10 });
    for (const [phase, [min, max]] of Object.entries(DEPLOY_TIMEOUT_LIMITS)) {
      const key = 'DEPLOY_' + phase.toUpperCase() + '_TIMEOUT_SECONDS';
      for (const value of [min, max]) expect(resolveDeployTimeouts({ [phase]: value })).toMatchObject({ [phase]: value });
      for (const value of [min - 1, max + 1, min + 0.5, '60', null]) expect(() => resolveDeployTimeouts({ [phase]: value })).toThrow();
      for (const value of ['', ' 90', '5e2', '0', '99999', 'NaN']) expect(() => resolveDeployTimeouts(null, { [key]: value })).toThrow(key);
    }
    expect(() => resolveDeployTimeouts({ typo: 10 } as never)).toThrow();
  });

  it('自定义源仅允许无凭据、无元字符的 HTTP(S) URL', () => {
    const target = { name: '站点', host: '127.0.0.1', username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site' };
    const custom = (urls: object) => ({ preset: 'custom', urls });
    for (const mirrors of [null, { preset: 'disabled' }, { preset: 'china' }, custom(CHINA_DEPLOY_MIRRORS), custom({ docker: 'http://cache:5000/hub' })]) {
      expect(DeployTargetUpdateSchema.parse({ ...target, timeouts: null, mirrors }).mirrors).toEqual(mirrors);
    }
    for (const url of ['file:///tmp', 'https://a:0', 'http://u:p@host', 'https://bad..host', 'https://x:99999',
      ...[';id', '\n', '/a/../b', '/%2f', '/$(whoami)', '/x#y', '?x=1', '/a|b', '/a b', '/x,direct', '/"a"', '/a&b', '/'.padEnd(260, 'a')].map(s => 'https://a.com' + s)]) {
      expect(DeployMirrorsSchema.safeParse(custom({ npm: url })).success, url).toBe(false);
    }
    for (const mirrors of [custom({}), custom({ docker: 'https://cache' }), { preset: 'china', urls: {} }, custom({ bad: 'https://x' })]) {
      expect(DeployTargetUpdateSchema.safeParse({ ...target, mirrors }).success).toBe(false);
    }
  });
});
