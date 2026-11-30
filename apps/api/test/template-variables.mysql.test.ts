import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { BuildRepository, projects, users, requireDisposableTestDatabase, TemplateScanRepository } from '@forgekit/db';
import { renderTemplateSource, resolveTemplateVariables } from '@forgekit/project-core';
import { ProjectsService } from '../src/projects.service';
import { DatabaseService } from '../src/database.service';

describe.skipIf(process.env.FORGEKIT_DB_INTEGRATION !== '1')('B29 real project configuration flow', () => {
  it('hits the populated fixture cache, edits revisioned values, and renders a queued snapshot with the original values', async () => {
    requireDisposableTestDatabase(process.env);
    const database = new DatabaseService(), service = new ProjectsService(database), slug = 'b29-api-' + randomUUID();
    const auth = { mode: 'oidc' as const, issuer: 'https://forgekit-integration.example', subject: slug };
    let projectId: string | undefined;
    try {
      const input = { name: slug, template: 'var-fixture' as const, features: [], templateVariables: { 'app.message': 'queued message' } };
      const cache = new TemplateScanRepository(database.db);
      const descriptor = await resolveTemplateVariables(input, cache);
      expect(descriptor.groups.flatMap(group => group.fields).map(field => field.path)).toEqual([
        'app.message', 'app.name', 'display.count', 'display.enabled', 'display.theme',
      ]);
      const write = vi.spyOn(cache, 'set');
      expect(await resolveTemplateVariables(input, cache)).toEqual(descriptor);
      expect(write).not.toHaveBeenCalled();
      const project = await service.create({ ...input, templateVersion: descriptor.templateVersion, templateDigest: descriptor.fileMapDigest }, auth);
      projectId = project.id;
      expect(project.templateConfiguration).toMatchObject({ revision: 1, templateVariables: { 'app.message': 'queued message' } });
      const loaded = await service.templateConfiguration(slug, auth);
      expect(loaded?.descriptor).toEqual(descriptor);
      const actor = (await service.findUserId(auth))!;
      const queued = await new BuildRepository(database.db).create({ projectId, template: 'var-fixture', sourceRef: 'template:var-fixture', triggeredBy: actor });
      const attempts = await Promise.allSettled([
        service.updateTemplateConfiguration(slug, { revision: 1, templateVariables: { 'app.message': 'edited one' } }, auth),
        service.updateTemplateConfiguration(slug, { revision: 1, templateVariables: { 'app.message': 'edited two' } }, auth),
      ]);
      expect(attempts.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(attempts.find(r => r.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
      const current = await service.templateConfiguration(slug, auth);
      expect(current?.configuration.revision).toBe(2);
      const snapshot = queued.sourceSnapshot!;
      const files = await renderTemplateSource({ ...snapshot, template: 'var-fixture' });
      expect(JSON.parse(files['src/template-config.json']!).message).toBe('queued message');
      const next = await new BuildRepository(database.db).create({ projectId, template: 'var-fixture', sourceRef: 'template:var-fixture', triggeredBy: actor });
      expect(next.sourceSnapshot?.configuration?.revision).toBe(2);
    } finally {
      if (projectId) await database.db.delete(projects).where(eq(projects.id, projectId));
      const actor = await service.findUserId(auth); if (actor) await database.db.delete(users).where(eq(users.id, actor));
      await database.onModuleDestroy();
    }
  }, 30000);
});
