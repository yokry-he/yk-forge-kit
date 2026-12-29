import { and, desc, eq } from 'drizzle-orm';
import type { DatabaseClient } from './index';
import { cloudAccounts, cloudAudit, deployTargets, projects } from './schema';

type Database = DatabaseClient['db'];
export type CloudAccountRow = typeof cloudAccounts.$inferSelect;
export type CloudAuditAction = 'created' | 'deleted' | 'validated' | 'instance_imported' | 'firewall_ensured';
export interface CloudAccountInput {
  provider: string;
  name: string;
  defaultRegion: string;
  encryptedCredentials: string;
}
export class CloudAccountNotFoundError extends Error { constructor() { super('cloud_account_not_found'); } }
export class CloudAccountLimitError extends Error { constructor() { super('cloud_account_limit'); } }

export class CloudAccountRepository {
  constructor(private readonly db: Database) {}

  list(projectId: string) {
    return this.db.select().from(cloudAccounts).where(eq(cloudAccounts.projectId, projectId))
      .orderBy(desc(cloudAccounts.createdAt)).limit(100);
  }

  async get(projectId: string, id: string): Promise<CloudAccountRow | null> {
    const [row] = await this.db.select().from(cloudAccounts)
      .where(and(eq(cloudAccounts.projectId, projectId), eq(cloudAccounts.id, id))).limit(1);
    return row ?? null;
  }

  async create(projectId: string, id: string, actor: string, input: CloudAccountInput): Promise<CloudAccountRow> {
    return this.db.transaction(async (tx) => {
      await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
      const existing = await tx.select({ id: cloudAccounts.id }).from(cloudAccounts).where(eq(cloudAccounts.projectId, projectId));
      if (existing.length >= 100) throw new CloudAccountLimitError();
      const now = new Date();
      const row: CloudAccountRow = { id, projectId, provider: input.provider, name: input.name,
        defaultRegion: input.defaultRegion, encryptedCredentials: input.encryptedCredentials, createdBy: actor,
        createdAt: now, updatedAt: now };
      await tx.insert(cloudAccounts).values(row);
      await tx.insert(cloudAudit).values({ projectId, accountId: id, actorUserId: actor, action: 'created' });
      return row;
    }, { isolationLevel: 'read committed' });
  }

  /** Unlink imported targets (their SSH config keeps working) and remove the encrypted credentials. */
  async remove(projectId: string, id: string, actor: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
      const [row] = await tx.select().from(cloudAccounts)
        .where(and(eq(cloudAccounts.projectId, projectId), eq(cloudAccounts.id, id))).for('update');
      if (!row) throw new CloudAccountNotFoundError();
      await tx.update(deployTargets).set({ cloudAccountId: null, cloudProvider: null, cloudRegion: null, cloudInstanceId: null })
        .where(and(eq(deployTargets.projectId, projectId), eq(deployTargets.cloudAccountId, id)));
      await tx.delete(cloudAccounts).where(eq(cloudAccounts.id, id));
      await tx.insert(cloudAudit).values({ projectId, accountId: id, actorUserId: actor, action: 'deleted' });
    }, { isolationLevel: 'read committed' });
  }

  async audit(projectId: string, actor: string, input: {
    accountId?: string; targetId?: string; instanceId?: string; action: CloudAuditAction;
  }): Promise<void> {
    await this.db.insert(cloudAudit).values({ projectId, accountId: input.accountId ?? null,
      targetId: input.targetId ?? null, instanceId: input.instanceId ?? null, actorUserId: actor, action: input.action });
  }
}