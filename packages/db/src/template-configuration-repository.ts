import { eq } from 'drizzle-orm';
import { TemplateConfigurationSchema, type TemplateConfiguration, type TemplateDescriptor } from '@forgekit/contracts';
import type { DatabaseClient } from './index';
import { projects, templateConfigurationAudit, templateScanCache } from './schema';
type Database = DatabaseClient['db'];
export class TemplateConfigurationConflict extends Error { constructor() { super('模板配置已变化，请刷新后重试。'); } }
export class TemplateScanRepository {
  constructor(private readonly db: Database) {}
  async get(key: string): Promise<TemplateDescriptor | null> {
    const [row] = await this.db.select().from(templateScanCache).where(eq(templateScanCache.cacheKey, key));
    return row?.descriptor ?? null;
  }
  async set(key: string, descriptor: TemplateDescriptor): Promise<void> {
    await this.db.insert(templateScanCache).values({ cacheKey: key, descriptor }).onDuplicateKeyUpdate({ set: { descriptor } });
  }
}
export class TemplateConfigurationRepository {
  constructor(private readonly db: Database) {}
  /** Parent lock serializes edits with build/Android snapshot capture. Audit never includes values. */
  async update(projectId: string, expectedRevision: number, configuration: TemplateConfiguration, actorUserId: string) {
    TemplateConfigurationSchema.parse(configuration);
    return this.db.transaction(async tx => {
      const [project] = await tx.select().from(projects).where(eq(projects.id, projectId)).for('update');
      const current = project?.templateConfiguration;
      if (!project || !current || current.revision !== expectedRevision || configuration.revision !== expectedRevision + 1 ||
        current.templateVersion !== configuration.templateVersion || current.templateDigest !== configuration.templateDigest ||
        current.schemaDigest !== configuration.schemaDigest || current.sampleId !== configuration.sampleId) throw new TemplateConfigurationConflict();
      const changedKeys = Object.keys(configuration.templateVariables).filter(key => current.templateVariables[key] !== configuration.templateVariables[key]).sort();
      await tx.update(projects).set({ templateConfiguration: configuration }).where(eq(projects.id, projectId));
      await tx.insert(templateConfigurationAudit).values({ projectId, actorUserId, revision: configuration.revision, changedKeys });
      return configuration;
    }, { isolationLevel: 'read committed' });
  }
}
