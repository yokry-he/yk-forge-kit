import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { externalIdentities, projectMemberships, projects, users, templateConfigurationAudit, TemplateConfigurationRepository, TemplateConfigurationConflict } from '@forgekit/db';
import { canAccessProject, type ProjectPermission } from '@forgekit/identity-core';
import { DatabaseService } from './database.service';
import { LOCAL_ADMIN_ID, resolveProjectPrincipal } from './project-authorization';
import type { ProjectAuthContext } from './project-auth-context';
import { IdentityAccountsService, identityMatches } from './identity-accounts.service';

import { resolveTemplateConfiguration, resolveTemplateVariables, type ProjectOptions } from '@forgekit/project-core';
import { TemplateConfigurationUpdateSchema, type TemplateConfiguration } from '@forgekit/contracts';
import { templateVariablesError } from './template-variables-error';

export type CreateProjectInput = ProjectOptions & { platforms?: import('@forgekit/contracts').BeginnerPlatform[] };

@Injectable()
export class ProjectsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(IdentityAccountsService) private readonly identities: IdentityAccountsService = new IdentityAccountsService(database)) {}

  private localAdminReady?: Promise<void>;

  // 每个数据库连接池首次使用时写入一次，避免 SSE 每次轮询都写库。多进程依赖主键去重。
  // 不创建外部身份或成员关系，保留本机项目后续通过 CLI 认领的语义。
  ensureLocalAdmin(): Promise<void> {
    return this.localAdminReady ??= this.database.db.insert(users)
      .values({ id: LOCAL_ADMIN_ID, displayName: '本地管理员' })
      .onDuplicateKeyUpdate({ set: { id: LOCAL_ADMIN_ID } })
      .then(() => undefined)
      .catch(() => {
        this.localAdminReady = undefined;
        throw new ServiceUnavailableException('本地管理员账户初始化失败，请检查数据库后重试。');
      });
  }

  async create(input: CreateProjectInput, auth: ProjectAuthContext) {
    let configuration: TemplateConfiguration;
    try {
      const descriptor = await resolveTemplateVariables(input);
      if (descriptor.groups.length && (!input.templateVersion || !input.templateDigest)) throw new BadRequestException('请先加载模板变量表单并提交模板版本与摘要。');
      configuration = await resolveTemplateConfiguration(input);
    } catch (error) { templateVariablesError(error); }
    const db = this.database.db;
    const actorUserId = auth.mode === 'oidc' ? await this.ensureUser(auth)
      : (await resolveProjectPrincipal(this, auth, 'project:update')).id;
    try {
      await db.transaction(async (tx) => {
        const projectId = randomUUID();
        await tx.insert(projects).values({
          id: projectId, slug: input.name, name: input.name,
          template: input.template, features: input.features, platforms: input.platforms, templateConfiguration: configuration,
        });
        if (auth.mode === 'oidc') await tx.insert(projectMemberships).values({ projectId, userId: actorUserId, role: 'owner' });
        await tx.insert(templateConfigurationAudit).values({ projectId, actorUserId, revision: 1, changedKeys: Object.keys(configuration.templateVariables).sort() });
      });
    } catch (error) {
      // mysql2 errors may be wrapped by Drizzle. Only translate the known unique constraint error.
      if (hasMysqlCode(error, 'ER_DUP_ENTRY')) throw new ConflictException('项目名称已存在。');
      throw error;
    }
    return this.findBySlug(input.name, auth);
  }

  async templateConfiguration(slug: string, auth: ProjectAuthContext) {
    const project = await this.findBySlug(slug, auth);
    const configuration = project.templateConfiguration;
    if (!configuration) return null;
    try {
      const descriptor = await resolveTemplateVariables({ name: project.slug, template: project.template as ProjectOptions['template'], features: project.features, ...configuration });
      if (descriptor.schemaDigest !== configuration.schemaDigest) throw new ConflictException('模板字段版本不匹配。');
      return { configuration, descriptor };
    } catch (error) { templateVariablesError(error); }
  }

  async updateTemplateConfiguration(slug: string, input: unknown, auth: ProjectAuthContext) {
    const project = await this.findBySlug(slug, auth, 'project:update');
    const parsed = TemplateConfigurationUpdateSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('模板配置或修订号格式无效。');
    if (!project.templateConfiguration || project.templateConfiguration.revision !== parsed.data.revision) throw new ConflictException('模板配置已变化，请刷新后重试。');
    const { id: actor } = await resolveProjectPrincipal(this, auth, 'project:update');
    try {
      const configuration = await resolveTemplateConfiguration({ name: project.slug, template: project.template as ProjectOptions['template'], features: project.features,
        ...project.templateConfiguration, templateVariables: parsed.data.templateVariables }, parsed.data.revision + 1);
      return await new TemplateConfigurationRepository(this.database.db).update(project.id, parsed.data.revision, configuration, actor);
    } catch (error) {
      if (error instanceof TemplateConfigurationConflict) throw new ConflictException(error.message);
      templateVariablesError(error);
    }
  }

  async list(auth: ProjectAuthContext) {
    const db = this.database.db;
    if (auth.mode === 'local') {
      return db.select().from(projects).orderBy(desc(projects.createdAt), desc(projects.id)).limit(50);
    }
    const rows = await db.select({ project: projects }).from(projects)
      .innerJoin(projectMemberships, eq(projectMemberships.projectId, projects.id))
      .innerJoin(externalIdentities, eq(externalIdentities.userId, projectMemberships.userId))
      .where(and(identityMatches(auth), inArray(projectMemberships.role, ['owner', 'editor', 'viewer'])))
      .orderBy(desc(projects.createdAt), desc(projects.id)).limit(50);
    return rows.map((row) => row.project);
  }

  async findBySlug(slug: string, auth: ProjectAuthContext, permission: ProjectPermission = 'project:read') {
    const db = this.database.db;
    if (auth.mode === 'local') {
      const [project] = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
      if (!project) throw new NotFoundException('项目不存在。');
      return project;
    }
    const [row] = await db.select({ project: projects, role: projectMemberships.role }).from(projects)
      .innerJoin(projectMemberships, eq(projectMemberships.projectId, projects.id))
      .innerJoin(externalIdentities, eq(externalIdentities.userId, projectMemberships.userId))
      .where(and(eq(projects.slug, slug), identityMatches(auth))).limit(1);
    if (!row) throw new NotFoundException('项目不存在或无权访问。');
    if (!canAccessProject(row.role, permission)) throw new ForbiddenException('当前项目角色无权执行此操作。');
    return row.project;
  }

  async findById(id: string, auth: ProjectAuthContext, permission: ProjectPermission = 'project:read') {
    const [project] = await this.database.db.select({ slug: projects.slug }).from(projects)
      .where(eq(projects.id, id)).limit(1);
    if (!project) throw new NotFoundException('项目不存在或无权访问。');
    return this.findBySlug(project.slug, auth, permission);
  }

  async findUserId(auth: Extract<ProjectAuthContext, { mode: 'oidc' }>): Promise<string | null> {
    return this.identities.findUserId(auth);
  }

  async ensureUser(auth: Extract<ProjectAuthContext, { mode: 'oidc' }>): Promise<string> {
    return this.identities.ensureUser(auth);
  }
}

function hasMysqlCode(error: unknown, code: string): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: unknown; cause?: unknown };
  return value.code === code || (value.cause !== error && hasMysqlCode(value.cause, code));
}
