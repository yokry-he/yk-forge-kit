import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, lt } from 'drizzle-orm';
import { HostSetupJobSchema, type HostSetupJob } from '@forgekit/contracts';
import type { DatabaseClient } from './index';
import { deployAudit, deployments, domainOperations, deployTargets, hostSetupJobs, hostSetupLogChunks } from './schema';

type Database = DatabaseClient['db'];
export type HostSetupJobRow = typeof hostSetupJobs.$inferSelect;
const active = ['pending', 'running'] as const;

export class HostSetupConflictError extends Error { constructor() { super('目标已存在正在进行的主机准备任务或目标不可用。'); } }
export class HostSetupNotFoundError extends Error { constructor() { super('主机准备任务不存在。'); } }

export class HostSetupRepository {
  constructor(private readonly db: Database) {}
  async get(id: string) {
    const [row] = await this.db.select().from(hostSetupJobs).where(eq(hostSetupJobs.id, id)).limit(1);
    return row ?? null;
  }
  list(projectId: string, limit = 20) {
    return this.db.select().from(hostSetupJobs).where(eq(hostSetupJobs.projectId, projectId)).orderBy(desc(hostSetupJobs.createdAt)).limit(limit);
  }
  stalePending(before: Date) {
    return this.db.select().from(hostSetupJobs).where(and(eq(hostSetupJobs.status, 'pending'), lt(hostSetupJobs.updatedAt, before)))
      .orderBy(asc(hostSetupJobs.updatedAt)).limit(50);
  }
  staleRunning(before: Date) {
    return this.db.select().from(hostSetupJobs).where(and(eq(hostSetupJobs.status, 'running'), lt(hostSetupJobs.updatedAt, before)))
      .orderBy(asc(hostSetupJobs.updatedAt)).limit(50);
  }
  async create(projectId: string, targetId: string, actorUserId: string, targetVersion: Date) {
    return this.db.transaction(async tx => {
      const [target] = await tx.select().from(deployTargets)
        .where(and(eq(deployTargets.projectId, projectId), eq(deployTargets.id, targetId))).for('update');
      // 与目标编辑、发布使用同一个行锁，确认之后的连接变动必须重新生成计划。
      if (!target || target.disabledAt || target.updatedAt.getTime() !== targetVersion.getTime()) throw new HostSetupConflictError();
      for (const table of [deployments, domainOperations]) {
        const rows = await tx.select({ id: table.id }).from(table)
          .where(and(eq(table.deployTargetId, targetId), inArray(table.status, [...active]))).limit(1);
        if (rows.length) throw new HostSetupConflictError();
      }
      const busy = await tx.select({ id: hostSetupJobs.id }).from(hostSetupJobs)
        .where(and(eq(hostSetupJobs.deployTargetId, targetId), inArray(hostSetupJobs.status, [...active]))).limit(1);
      if (busy.length) throw new HostSetupConflictError();
      const row = { id: randomUUID(), projectId, deployTargetId: targetId, status: 'pending' as const,
        distro: null, errorCode: null, startedAt: null, finishedAt: null, createdAt: new Date(), updatedAt: new Date() };
      await tx.insert(hostSetupJobs).values(row);
      await tx.insert(deployAudit).values({ projectId, targetId, actorUserId, action: 'host_setup' });
      return row;
    }, { isolationLevel: 'read committed' });
  }
  async transition(id: string, from: 'pending' | 'running', to: 'running' | 'succeeded' | 'failed', distro?: string, errorCode: string | null = null) {
    if ((from === 'pending' && !['running', 'failed'].includes(to)) || (from === 'running' && to === 'running')) throw new HostSetupConflictError();
    const current = await this.get(id);
    if (!current) throw new HostSetupNotFoundError();
    const now = new Date();
    const [result] = await this.db.update(hostSetupJobs).set({
      status: to, distro: distro ?? current.distro, errorCode,
      ...(to === 'running' ? { startedAt: now } : { finishedAt: now }),
      updatedAt: now,
    }).where(and(eq(hostSetupJobs.id, id), eq(hostSetupJobs.status, from)));
    // 重投和超时补偿可能并发，只有拿到状态转换权的消费者能执行 SSH。
    if (result.affectedRows !== 1) throw new HostSetupConflictError();
  }
}

export class HostSetupLogRepository {
  constructor(private readonly db: Database) {}
  async append(input: { jobId: string; stream: 'stdout' | 'stderr' | 'system'; content: string }) {
    return this.db.transaction(async tx => {
      const [job] = await tx.select({ id: hostSetupJobs.id }).from(hostSetupJobs).where(eq(hostSetupJobs.id, input.jobId)).for('update');
      if (!job) throw new HostSetupNotFoundError();
      const [last] = await tx.select({ seq: hostSetupLogChunks.seq }).from(hostSetupLogChunks).where(eq(hostSetupLogChunks.jobId, input.jobId)).orderBy(desc(hostSetupLogChunks.seq)).limit(1).for('update');
      const next = (last?.seq ?? 0) + 1;
      if (next > 4294967295) throw new RangeError('host_setup_log_sequence_exhausted');
      const row = { ...input, ts: new Date(), seq: next };
      await tx.insert(hostSetupLogChunks).values(row);
      return row;
    }, { isolationLevel: 'read committed' });
  }
  async highestSeq(jobId: string) {
    const [row] = await this.db.select({ seq: hostSetupLogChunks.seq }).from(hostSetupLogChunks).where(eq(hostSetupLogChunks.jobId, jobId)).orderBy(desc(hostSetupLogChunks.seq)).limit(1);
    return row?.seq ?? 0;
  }
  listSince(jobId: string, seq = 0, limit = 500) {
    if (!Number.isInteger(seq) || seq < 0 || !Number.isInteger(limit) || limit < 1 || limit > 1000) throw new RangeError('invalid_host_setup_log_cursor');
    return this.db.select().from(hostSetupLogChunks).where(and(eq(hostSetupLogChunks.jobId, jobId), gt(hostSetupLogChunks.seq, seq)))
      .orderBy(asc(hostSetupLogChunks.seq)).limit(limit);
  }
}

export function serializeHostSetupJob(row: HostSetupJobRow): HostSetupJob {
  const { updatedAt: _, ...job } = row;
  return HostSetupJobSchema.parse({ ...job, createdAt: row.createdAt.toISOString(), startedAt: row.startedAt?.toISOString() ?? null, finishedAt: row.finishedAt?.toISOString() ?? null });
}
