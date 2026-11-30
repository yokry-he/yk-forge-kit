import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException, Module, NotFoundException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TemplateConfigurationRepository, TemplateScanRepository, TemplateConfigurationConflict } from '@forgekit/db';
import { resolveTemplateConfiguration, resolveTemplateVariables } from '@forgekit/project-core';
import { canAccessProject, type ProjectPermission } from '@forgekit/identity-core';
import { ProjectTemplatesController } from '../src/project-templates.controller';
import { ProjectsController, parseCreateProject } from '../src/projects.controller';
import { ProjectsService } from '../src/projects.service';
import { DatabaseService } from '../src/database.service';
import { IdentityAccountsService } from '../src/identity-accounts.service';
import { ProjectApiGuard } from '../src/project-api.guard';
import { AuthService } from '../src/auth.service';

const actor = randomUUID(), projectId = randomUUID();
const input = { name: 'variable-demo', template: 'var-fixture' as const, features: [], templateVariables: { 'app.message': 'public text' } };
const configuration = await resolveTemplateConfiguration(input);
const project = { id: projectId, slug: input.name, template: input.template, features: [], templateConfiguration: configuration };
const cacheGet = vi.spyOn(TemplateScanRepository.prototype, 'get').mockResolvedValue(null);
const cacheSet = vi.spyOn(TemplateScanRepository.prototype, 'set').mockResolvedValue();
const update = vi.spyOn(TemplateConfigurationRepository.prototype, 'update');
const find = vi.spyOn(ProjectsService.prototype, 'findBySlug').mockImplementation(async (slug, auth, permission: ProjectPermission = 'project:read') => {
  if (slug !== input.name || (auth.mode === 'oidc' && auth.subject === 'outsider')) throw new NotFoundException();
  if (auth.mode === 'oidc' && !canAccessProject(auth.subject, permission)) throw new ForbiddenException();
  return project as never;
});
const transaction = vi.fn();
@Module({ controllers: [ProjectTemplatesController, ProjectsController], providers: [ProjectsService, ProjectApiGuard,
  { provide: DatabaseService, useValue: { db: { transaction } } },
  { provide: IdentityAccountsService, useValue: { ensureUser: async () => actor, findUserId: async () => actor } },
  { provide: AuthService, useValue: { authenticate: async (header?: string) => {
    if (!header) throw new UnauthorizedException(); return { issuer: 'https://issuer.example', subject: header.replace('Bearer ', '') };
  } } },
] }) class TestApp {}
let app: INestApplication, base: string;
const request = (path: string, role: string | null = 'owner', method = 'GET', body?: unknown, extra?: Record<string, string>) => fetch(base + path, {
  method, headers: { ...(role ? { authorization: 'Bearer ' + role } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...extra },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
beforeAll(async () => {
  vi.stubEnv('AUTH_MODE', 'oidc'); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('OIDC_ISSUER', 'https://issuer.example');
  vi.stubEnv('OIDC_API_AUDIENCE', 'forgekit-api'); vi.stubEnv('OIDC_JWKS_URL', 'https://issuer.example/jwks');
  app = await NestFactory.create(TestApp, { logger: false }); await app.listen(0, '127.0.0.1'); base = `${await app.getUrl()}/api/v1`;
});
afterAll(async () => { await app.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
beforeEach(() => { vi.clearAllMocks(); update.mockImplementation(async (_id, _revision, value) => value); });
describe('B29 detected-variable HTTP contract', () => {
  it('authenticates discovery, returns defaults/fields and supports ETags', async () => {
    const path = '/project-templates/var-fixture/variables?features=';
    expect((await request(path, null)).status).toBe(401);
    const response = await request(path, 'viewer'); expect(response.status).toBe(200);
    const descriptor = await response.json(); expect(descriptor.groups[0].fields.map((f: { path: string }) => f.path)).toEqual(['app.message', 'app.name']);
    expect(descriptor.groups[0].fields[0]).toMatchObject({ label: 'app.message', required: true, type: 'string' });
    expect(cacheGet).toHaveBeenCalledOnce(); expect(cacheSet).toHaveBeenCalledOnce();
    expect((await request(path, 'viewer', 'GET', undefined, { 'if-none-match': response.headers.get('etag')! })).status).toBe(304);
  });
  it('lists Chinese samples and resolves H5 without enrichment through HTTP', async () => {
    expect((await request('/project-templates', null)).status).toBe(401);
    const templates = await (await request('/project-templates')).json();
    expect(templates.flatMap((t: { samples: unknown[] }) => t.samples)).toHaveLength(6);
    const samples = await (await request('/project-templates/nuxt-site/samples')).json();
    expect(samples.map((s: { id: string }) => s.id)).toEqual(['company-site', 'editorial-blog']);
    expect(samples[0]).toMatchObject({ name: '企业服务官网', icon: '▤' });
    const h5 = await (await request('/project-templates/vue-web/variables?sampleId=h5-event')).json();
    const fields = h5.groups.flatMap((g: { fields: { path: string; label: string; required: boolean; default?: unknown }[] }) => g.fields);
    expect(fields).toHaveLength(4);
    for (const field of fields) { expect(field.label).toBe(field.path); expect(field.required).toBe(true); expect(field.default).toBeUndefined(); }
  });
  it('rejects stale versions, unsupported samples and invalid features instead of returning an empty form', async () => {
    expect((await request('/project-templates/var-fixture/variables?version=old')).status).toBe(409);
    expect((await request('/project-templates/var-fixture/variables?sampleId=missing')).status).toBe(400);
    expect((await request('/project-templates/var-fixture/variables?features=router')).status).toBe(400);
    expect((await request('/project-templates/unknown/variables')).status).toBe(400);
  });
  it.each([
    { template: 'vue-web', sampleId: 'unknown-sample' },
    { template: 'vue-web', sampleId: 'company-site' },
    { template: 'vue-web', sampleId: 123 },
  ])('rejects invalid sample selection with HTTP 400: %j', async (selection) => {
    const response = await request('/projects', 'owner', 'POST', { name: input.name, features: [], ...selection });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'unsupported_sample' });
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each([
    { template: 'nuxt-site' as const, sampleId: 'company-site' },
    { template: 'vue-web' as const },
  ])('creates a project with a valid sample or no sample: %j', async (selection) => {
    const payload = { name: input.name, features: [], ...selection };
    const descriptor = await resolveTemplateVariables(payload), writes: unknown[] = [];
    transaction.mockImplementationOnce(async (run: (tx: unknown) => Promise<void>) => run({ insert: () => ({ values: async (row: unknown) => { writes.push(row); } }) }));
    const response = await request('/projects', 'owner', 'POST', { ...payload, templateVersion: descriptor.templateVersion, templateDigest: descriptor.fileMapDigest });
    expect(response.status).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
    expect(writes[0]).toMatchObject({ template: selection.template, templateConfiguration: { sampleId: selection.sampleId ?? null } });
  });
  it('validates identity, types and unknown/missing fields before any create transaction', async () => {
    const descriptor = await resolveTemplateVariables(input);
    const payload = { ...input, templateVersion: descriptor.templateVersion, templateDigest: descriptor.fileMapDigest };
    expect(parseCreateProject(payload)).toEqual(payload);
    const service = app.get(ProjectsService), auth = { mode: 'oidc' as const, issuer: 'https://issuer.example', subject: 'owner' };
    for (const [patch, status] of [
      [{ templateDigest: '0'.repeat(64) }, 409], [{ templateVersion: 'old' }, 409],
      [{ templateVariables: {} }, 400], [{ templateVariables: { 'app.typo': 'x' } }, 400],
      [{ templateVariables: { 'app.message': '   ' } }, 400],
    ] as const) await expect(service.create({ ...payload, ...patch }, auth)).rejects.toMatchObject({ status });
    expect(transaction).not.toHaveBeenCalled();
  });
  it('dry-renders and persists the selectable fixture with resolved defaults and key-only creation audit', async () => {
    const descriptor = await resolveTemplateVariables(input), writes: Array<{ table: unknown; row: unknown }> = [];
    transaction.mockImplementationOnce(async (run: (tx: unknown) => Promise<void>) => run({ insert: (table: unknown) => ({ values: async (row: unknown) => { writes.push({ table, row }); } }) }));
    const response = await request('/projects', 'owner', 'POST', { ...input, templateVersion: descriptor.templateVersion, templateDigest: descriptor.fileMapDigest });
    expect(response.status).toBe(201);
    expect(writes[0]?.row).toMatchObject({ template: 'var-fixture', templateConfiguration: { revision: 1, templateVariables: { 'app.message': 'public text', 'display.count': 3, 'display.enabled': true } } });
    expect(writes[2]?.row).toMatchObject({ actorUserId: actor, revision: 1, changedKeys: ['app.message', 'app.name', 'display.count', 'display.enabled', 'display.theme'] });
    expect(JSON.stringify(writes[2]?.row)).not.toContain('public text');
  });
  it('uses project read/update authorization, revision CAS and never triggers a build on edit', async () => {
    const path = `/projects/${input.name}/template-configuration`;
    expect((await request(path, 'viewer')).status).toBe(200);
    expect((await request(path, 'outsider')).status).toBe(404);
    expect((await request(path, 'viewer', 'PUT', { revision: 1, templateVariables: input.templateVariables })).status).toBe(403);
    const response = await request(path, 'editor', 'PUT', { revision: 1, templateVariables: { 'app.message': 'edited text' } });
    expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ revision: 2, templateVariables: { 'app.message': 'edited text' } });
    expect(update).toHaveBeenCalledWith(projectId, 1, expect.objectContaining({ revision: 2 }), actor);
    expect((await request(path, 'owner', 'PUT', { revision: 2, templateVariables: input.templateVariables })).status).toBe(409);
    update.mockRejectedValueOnce(new TemplateConfigurationConflict());
    expect((await request(path, 'owner', 'PUT', { revision: 1, templateVariables: input.templateVariables })).status).toBe(409);
    expect(transaction).not.toHaveBeenCalled();
  });
  it('keeps legacy configuration reads empty', async () => {
    find.mockResolvedValueOnce({ ...project, templateConfiguration: null } as never);
    const response = await request(`/projects/${input.name}/template-configuration`);
    expect(response.status).toBe(200); expect(await response.text()).toBe('');
  });
});
