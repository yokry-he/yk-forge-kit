import { randomUUID } from 'node:crypto';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostSetupPlanHash, planHostSetup } from '@forgekit/stack-detect';
import { DEPLOY_TIMEOUT_DEFAULTS, DEPLOY_TIMEOUT_DEFAULTS_KEY } from '@forgekit/contracts';
import { DeployQueueService } from '../src/deploy-queue.service';

const { records, getJob, get, set } = vi.hoisted(() => {
  const records = new Map<string, string>();
  return { records, getJob: vi.fn(), get: vi.fn(async (key: string) => records.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => records.set(key, value)) };
});
vi.mock('bullmq', () => ({
  Queue: class {
    on = vi.fn();
    waitUntilReady = vi.fn();
    add = vi.fn(async () => ({ id: '1' }));
    getJob = getJob;
    client = {
      set,
      get,
      del: async (key: string) => Number(records.delete(key)),
    };
  },
}));

describe('读取部署超时默认值', () => {
  afterEach(() => { records.clear(); vi.unstubAllEnvs(); });
  it('优先采用 Worker 快照，缺失时使用 API 默认值，非法值不静默回退', async () => {
    vi.stubEnv('REDIS_URL', 'redis://localhost');
    vi.stubEnv('DEPLOY_BUILD_TIMEOUT_SECONDS', '1234');
    const queue = new DeployQueueService();
    await expect(queue.timeoutDefaults()).resolves.toMatchObject({ build: 1234 });
    const configured = { ...DEPLOY_TIMEOUT_DEFAULTS, build: 3210 };
    records.set(DEPLOY_TIMEOUT_DEFAULTS_KEY, JSON.stringify(configured));
    await expect(queue.timeoutDefaults()).resolves.toEqual(configured);
    for (const invalid of ['not-json', '{}', JSON.stringify({ ...configured, health: -1 })]) {
      records.set(DEPLOY_TIMEOUT_DEFAULTS_KEY, invalid);
      await expect(queue.timeoutDefaults()).rejects.toThrow('部署 Worker 提供的超时默认值无效');
    }
    get.mockRejectedValueOnce(new Error('sensitive'));
    await expect(queue.timeoutDefaults()).rejects.toThrow('部署队列暂时无法读取超时默认值');
  });
  it('未配置队列时仍校验 API 设置，不回显原始值', async () => {
    vi.stubEnv('REDIS_URL', undefined);
    vi.stubEnv('DEPLOY_BUILD_TIMEOUT_SECONDS', '3200');
    const queue = new DeployQueueService();
    await expect(queue.timeoutDefaults()).resolves.toMatchObject({ build: 3200 });
    vi.stubEnv('DEPLOY_BUILD_TIMEOUT_SECONDS', 'wrong');
    await expect(queue.timeoutDefaults()).rejects.toThrow('部署超时默认值无效');
  });
});

describe('主机准备计划确认', () => {
  const input = { projectId: randomUUID(), targetId: randomUUID(), targetVersion: new Date().toISOString(), mirror: 'none' as const };
  const actor = randomUUID();
  const plan = planHostSetup({ distro: 'debian', codename: 'bookworm' });
  beforeEach(() => {
    vi.stubEnv('REDIS_URL', 'redis://localhost');
    getJob.mockResolvedValue({ finishedOn: Date.now(), returnvalue: plan });
  });
  afterEach(() => { records.clear(); vi.clearAllMocks(); vi.unstubAllEnvs(); });

  it('凭证只保存五分钟的计划摘要，绑定项目、目标版本、镜像和操作者，并发确认仅一次成功', async () => {
    const queue = new DeployQueueService();
    const { planToken } = await queue.planSetup(input, actor);
    const hash = hostSetupPlanHash(plan);
    expect(set).toHaveBeenCalledWith(expect.any(String), hash, { EX: 300 });
    for (const change of [{ projectId: randomUUID() }, { targetId: randomUUID() },
      { targetVersion: new Date(0).toISOString() }, { mirror: 'ustc' as const }]) {
      await expect(queue.takePlan({ ...input, ...change }, actor, planToken)).rejects.toBeInstanceOf(ConflictException);
    }
    await expect(queue.takePlan(input, randomUUID(), planToken)).rejects.toBeInstanceOf(ConflictException);
    const consume = () => queue.takePlan(input, actor, planToken);
    const results = await Promise.allSettled([consume(), consume()]);
    expect(results).toEqual(expect.arrayContaining([
      { status: 'fulfilled', value: hash }, { status: 'rejected', reason: expect.any(ConflictException) },
    ]));
    await expect(consume()).rejects.toBeInstanceOf(ConflictException);
  });

  it('过期凭证和与请求不一致的计划都不可执行', async () => {
    const queue = new DeployQueueService();
    const { planToken } = await queue.planSetup(input, actor);
    records.clear();
    await expect(queue.takePlan(input, actor, planToken)).rejects.toBeInstanceOf(ConflictException);
    await expect(queue.planSetup({ ...input, mirror: 'aliyun' }, actor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(records.size).toBe(0);
  });
});
