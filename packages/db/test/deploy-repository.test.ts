import { DeployConfigSchema } from '@forgekit/contracts';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/mysql2';
import type { DatabaseClient } from '../src/index';
import { DeployConflictError, DeployRepository, type DeploymentRow, type DeployTargetRow } from '../src/deploy-repository';
import { deployAudit, deployments } from '../src/schema';

// Scripted SQL snapshots exercise the real repository without requiring a MySQL server.
function database(responses: unknown[][]) {
  const values = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn((_patch: unknown) => ({ where: vi.fn() }));
  const tx = {
    update: vi.fn(() => ({ set })),
    select: vi.fn(() => {
      const rows = responses.shift();
      if (!rows) throw new Error('unexpected_select');
      return Object.assign(Promise.resolve(rows), {
        from() { return this; }, where() { return this; }, for() { return this; }, limit() { return this; },
      });
    }),
    insert: vi.fn((_table: unknown) => ({ values })),
  };
  const transaction = vi.fn(async (work: (transaction: typeof tx) => Promise<unknown>) => work(tx));
  const repository = new DeployRepository({ transaction, select: tx.select } as unknown as DatabaseClient['db']);
  return { repository, transaction, tx, values, responses, set };
}

const id = randomUUID(), releaseA = randomUUID(), now = new Date();
const target: DeployTargetRow = { id, projectId: id, kind: 'ssh', name: 'site', host: 'example.com', port: 22,
  username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5, proxyListen: null, timeouts: null, mirrors: null,
  mode: 'static', config: null, cloudProvider: null, cloudAccountId: null, cloudRegion: null, cloudInstanceId: null,
  currentReleaseId: releaseA, encryptedPrivateKey: 'test-only-ciphertext', disabledAt: null,
  createdBy: id, createdAt: now, updatedAt: now };
const original: DeploymentRow = { id: randomUUID(), projectId: id, buildId: id, deployTargetId: id, environmentId: id,
  mode: 'static', config: null,
  status: 'succeeded', action: 'deploy', releaseId: releaseA, rollbackOf: null, triggeredBy: id, retained: true,
  errorMessage: null, startedAt: now, deadlineAt: null, finishedAt: now, createdAt: now, updatedAt: now };
const input = { projectId: id, buildId: id, deployTargetId: id, actor: id, rollbackOf: original.id };
function rollbackSnapshots(previous = original, active: unknown[] = []) {
  return [[{ id }], [target], [], [], active,
    [{ id, projectId: id, status: 'succeeded', artifactKey: 'artifact', artifactSha256: 'a'.repeat(64) }],
    [previous], [{ id, projectId: id, name: 'production', createdAt: now, updatedAt: now }]];
}

describe('B12 repository recovery and locking', () => {
  it('领取任务和写入截止时间同事务，恢复不重复计算阶段预算', async () => {
    const pending = { ...original, status: 'pending', startedAt: null, finishedAt: null };
    const { repository, set } = database([[pending], [{ id }], [pending]]);
    await repository.transition(original.id, 'pending', 'running', null, undefined, 2_810_000);
    const patch = set.mock.calls[0]![0] as Partial<DeploymentRow>;
    expect(patch.status).toBe('running');
    expect(patch.deadlineAt!.getTime() - patch.startedAt!.getTime()).toBe(2_810_000);
    await expect(repository.transition(original.id, 'pending', 'running', null, undefined, -1)).rejects.toThrow('invalid_deploy_budget');
  });
  it('失联查询按任务截止时间筛选，只有未设置截止时间的旧任务按原预算判断', () => {
    const repository = new DeployRepository(drizzle.mock({ mode: 'default' }) as DatabaseClient['db']);
    const cutoff = new Date('2026-12-31T12:00:00Z');
    const running = repository.stale('running', cutoff).toSQL();
    expect(running.sql).toContain('`deadline_at` < ? or (`deployments`.`deadline_at` is null and `deployments`.`updated_at` < ?)');
    expect(running.params.slice(0, 3)).toEqual(['running', '2026-12-31 12:00:00.000', '2026-12-31 11:54:30.000']);
    expect(repository.stale('pending', cutoff).toSQL().params.slice(0, 2)).toEqual(['pending', '2026-12-31 12:00:00.000']);
  });
  it('accepts a retained SQL-current release when remote state may differ after a failed deployment', async () => {
    // A is retained and SQL-current. B has switched remotely, then failed before SQL
    // success was persisted, so there is no active job and SQL still reports A.
    const { repository, tx, values, responses } = database(rollbackSnapshots());
    const recovery = await repository.create(input);
    expect(recovery).toMatchObject({ status: 'pending', action: 'rollback', releaseId: releaseA, rollbackOf: original.id });
    expect(tx.insert.mock.calls.map(([table]) => table)).toEqual([deployments, deployAudit]);
    expect(values).toHaveBeenLastCalledWith(expect.objectContaining({ deploymentId: recovery.id, action: 'rollback' }));
    expect(responses).toEqual([]);
  });
  it.each([
    { retained: false }, { status: 'failed' as const }, { action: 'rollback' as const },
    { buildId: randomUUID() }, { releaseId: null },
  ])('still rejects an unavailable rollback source: %j', async patch => {
    const { repository, values } = database(rollbackSnapshots({ ...original, ...patch }));
    await expect(repository.create(input)).rejects.toBeInstanceOf(DeployConflictError);
    expect(values).not.toHaveBeenCalled();
  });
  it('still rejects rollback while the target has an active job', async () => {
    const { repository, values } = database(rollbackSnapshots(original, [{ id: randomUUID() }]));
    await expect(repository.create(input)).rejects.toBeInstanceOf(DeployConflictError);
    expect(values).not.toHaveBeenCalled();
  });
  it('主机正在准备时拒绝回滚', async () => {
    const { repository, values } = database([[{ id }], [target], [{ id }]]);
    await expect(repository.create(input)).rejects.toBeInstanceOf(DeployConflictError);
    expect(values).not.toHaveBeenCalled();
  });
  it('uses transaction-local READ COMMITTED for absent-target insertion', async () => {
    const { repository, transaction, values } = database([[{ id }], [], []]);
    await repository.saveTarget(id, randomUUID(), id, { name: 'site', host: 'example.com', port: 22,
      username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5,
      proxyListen: '127.0.0.1:18090', timeouts: { build: 2100 }, mirrors: { preset: 'china' } }, 'test-only-ciphertext', true);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ proxyListen: '127.0.0.1:18090', timeouts: { build: 2100 }, mirrors: { preset: 'china' } }));
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'read committed' });
  });
  it('已有发布历史时可单独调整或清除监听地址和执行设置，省略字段时不覆盖旧值', async () => {
    const old = { ...target, mode: 'container', proxyListen: '127.0.0.1:18090', timeouts: { build: 2100 }, mirrors: { preset: 'china' } };
    const metadata = { name: 'site', host: 'example.com', port: 22, username: 'deploy',
      hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5 };
    for (const patch of [{ proxyListen: '[::1]:18091' }, { proxyListen: null }, { timeouts: { pull: 30 } },
      { mirrors: { preset: 'disabled' } }, { timeouts: null, mirrors: null }, {}] as const) {
      const { repository, set } = database([[{ id }], [old], [], [], [], [{ id: original.id }]]);
      await repository.saveTarget(id, id, id, { ...metadata, ...patch }, undefined);
      expect(set).toHaveBeenCalledWith({ ...metadata, ...patch });
    }
  });
});

it('回滚复用原版本配置，不套用后来修改的端口或健康检查', async () => {
  const config = DeployConfigSchema.parse({ containerPort: 8080 });
  const snapshots = rollbackSnapshots({ ...original, mode: 'container', config });
  snapshots[1] = [{ ...target, mode: 'container', config: DeployConfigSchema.parse({ containerPort: 9000 }) }];
  const { repository } = database(snapshots);
  expect(await repository.create(input)).toMatchObject({ mode: 'container', config });
});

describe('应用推荐的事务边界', () => {
  const current = { ...target, mode: 'static' as const, config: null };
  const config = DeployConfigSchema.parse({ containerPort: 8080 });
  it('不回写 SSH 数据，记录独立审计', async () => {
    const { repository, values, set } = database([[current], [], [], [], []]);
    await repository.applyRecommendation(current, id, 'container', config);
    expect(set).toHaveBeenCalledWith({ mode: 'container', config });
    expect(values).toHaveBeenCalledWith({ projectId: id, actorUserId: id, targetId: id, action: 'recommendation_applied' });
  });
  it('禁止历史目标改模式、并发覆盖或准备期间修改', async () => {
    for (const rows of [[[current], [], [], [], [{ id }]], [[current], [{ id }]], [[{ ...current, updatedAt: new Date(0) }]]]) {
      const { repository, set } = database(rows);
      await expect(repository.applyRecommendation(current, id, 'container', config)).rejects.toBeInstanceOf(DeployConflictError);
      expect(set).not.toHaveBeenCalled();
    }
  });
});
