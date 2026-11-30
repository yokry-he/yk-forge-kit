import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { TemplateConfiguration, TemplateDescriptor } from '@forgekit/contracts';
import { createDatabaseClient, requireDisposableTestDatabase, projects, users, builds, templateConfigurationAudit, templateScanCache,
  BuildRepository, TemplateConfigurationRepository, TemplateConfigurationConflict, TemplateScanRepository, AndroidRepository } from '../src';
const configuration = (revision = 1, message = 'queued public text'): TemplateConfiguration => ({ sampleId: null,
  templateVersion: 'b29-test-version', templateDigest: 'a'.repeat(64), schemaDigest: 'b'.repeat(64), templateVariables: { 'app.message': message }, revision });
describe.skipIf(process.env.FORGEKIT_DB_INTEGRATION !== '1')('B29 MySQL immutable configuration snapshots', () => {
  it('migrates legacy rows, caches descriptors, serializes edits, audits keys and captures build/Android input atomically', async () => {
    const client = createDatabaseClient(requireDisposableTestDatabase(process.env));
    const actor = randomUUID(), pid = randomUUID(), legacy = randomUUID(), cacheKey = 'c'.repeat(64);
    const repo = new TemplateConfigurationRepository(client.db), builder = new BuildRepository(client.db), android = new AndroidRepository(client.db);
    try {
      await migrate(client.db, { migrationsFolder: resolve(process.cwd(), 'drizzle') });
      await client.db.insert(users).values({ id: actor, displayName: 'B29 integration' });
      await client.db.insert(projects).values([
        { id: pid, slug: `b29-${pid}`, name: 'B29', template: 'uniapp', features: [], templateConfiguration: configuration() },
        { id: legacy, slug: `b29-${legacy}`, name: 'Legacy', template: 'vue-web', features: [] },
      ]);
      const [old] = await client.db.select().from(projects).where(eq(projects.id, legacy));
      expect(old?.templateConfiguration).toBeNull();
      const legacyBuild = await builder.create({ projectId: legacy, template: 'vue-web', sourceRef: 'template:vue-web', triggeredBy: actor });
      expect(legacyBuild.sourceSnapshot).toMatchObject({ name: old?.slug, configuration: null });
      const queued = await builder.create({ projectId: pid, template: 'uniapp', sourceRef: 'template:uniapp', triggeredBy: actor });
      await android.save(pid, { packageName: 'com.example.fixture', appId: '__UNI__TEST123', appKey: 'public-test-key', versionName: '1.0.0', versionCode: 1 }, undefined, actor);
      const androidJob = await android.create(pid, { buildType: 'debug', kind: 'apk' }, actor);
      const attempts = await Promise.allSettled([repo.update(pid, 1, configuration(2, 'edited one'), actor), repo.update(pid, 1, configuration(2, 'edited two'), actor)]);
      expect(attempts.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(attempts.filter(r => r.status === 'rejected')).toHaveLength(1);
      const rejected = attempts.find(r => r.status === 'rejected') as PromiseRejectedResult;
      expect(rejected.reason).toBeInstanceOf(TemplateConfigurationConflict);
      expect((await builder.get(queued.id))?.sourceSnapshot?.configuration).toEqual(configuration());
      expect((await android.get(androidJob.id))?.source.configuration).toEqual(configuration());
      expect(await client.db.select().from(builds).where(eq(builds.projectId, pid))).toHaveLength(1); // Saving does not enqueue.
      const next = await builder.create({ projectId: pid, template: 'uniapp', sourceRef: 'template:uniapp', triggeredBy: actor });
      expect(next.sourceSnapshot?.configuration?.revision).toBe(2);
      const audit = await client.db.select().from(templateConfigurationAudit).where(eq(templateConfigurationAudit.projectId, pid));
      expect(audit).toHaveLength(1); expect(audit[0]).toMatchObject({ actorUserId: actor, revision: 2, changedKeys: ['app.message'] });
      expect(JSON.stringify(audit)).not.toMatch(/queued public text|edited one|edited two/);
      const cache = new TemplateScanRepository(client.db);
      expect(await cache.get(cacheKey)).toBeNull();
      const descriptor: TemplateDescriptor = { templateId: 'uniapp', sampleId: null, templateVersion: 'test-version', features: [],
        fileMapDigest: 'a'.repeat(64), schemaDigest: 'b'.repeat(64), scannerVersion: 'b29-json-v1', groups: [], skippedFiles: 0 };
      await cache.set(cacheKey, descriptor); await cache.set(cacheKey, descriptor);
      expect(await cache.get(cacheKey)).toEqual(descriptor);
    } finally {
      await client.db.delete(templateScanCache).where(eq(templateScanCache.cacheKey, cacheKey));
      await client.db.delete(projects).where(eq(projects.id, pid)); await client.db.delete(projects).where(eq(projects.id, legacy));
      await client.db.delete(users).where(eq(users.id, actor)); await client.close();
    }
  }, 30000);
});
