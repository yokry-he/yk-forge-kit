import { isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { analyzeDirectory } from '@forgekit/stack-detect';
import { checkedPath } from '@forgekit/artifact-store';
import { getProjectTemplate } from '@forgekit/project-core';
import { DeployAnalysisSchema, DEPLOY_SOURCE_PREFIX,
  HostSetupLogEventSchema, type HostSetupMirror, type HostSetupExecuteRequest, DeployTargetSchema, DeploymentSchema, DeployLogEventSchema, type DeployTargetCreate, type DeployTargetUpdate } from '@forgekit/contracts';
import { BuildRepository, HostSetupLogRepository, HostSetupRepository, serializeHostSetupJob,
  HostSetupConflictError, DeployRepository, DeployLogRepository, DeployConflictError, DeployNotFoundError, deployEncryptionKey,
  encryptDeployKey, requireUnencryptedPrivateKey, type DeploymentRow, type DeployTargetRow } from '@forgekit/db';
import { DatabaseService } from './database.service';
import { ProjectsService } from './projects.service';
import { DeployQueueService } from './deploy-queue.service';
import { InvitationRateLimiter } from './invitation-rate-limiter';
import { authorizeDeployment } from './project-authorization';
import type { ProjectAuthContext } from './project-auth-context';

@Injectable()
export class DeploysService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(DeployQueueService) private readonly queue: DeployQueueService,
    @Inject(InvitationRateLimiter) private readonly limiter: InvitationRateLimiter) {}
  private get repository() { return new DeployRepository(this.database.db); }
  private async authorize(projectId: string, auth: ProjectAuthContext, permission: 'deploy:read' | 'deploy:run' | 'deploy:manage', poll = false) {
    return authorizeDeployment(this.projects, this.limiter, projectId, auth, permission,
      permission === 'deploy:read' ? undefined : poll ? 'runtime-poll' : 'deploy-write');
  }
  private encryptionKey() {
    try { return deployEncryptionKey(process.env.FORGEKIT_DEPLOY_ENCRYPTION_KEY); }
    catch { throw new ServiceUnavailableException('部署密钥加密尚未配置。'); }
  }
  private async analysis(projectId: string, buildId: string, actor: string) {
    const build = await new BuildRepository(this.database.db).get(buildId);
    if (!build || build.projectId !== projectId) throw new NotFoundException('构建不存在。');
    if (build.target !== 'h5' || build.status !== 'succeeded' || !build.artifactSha256 || !build.artifactKey?.startsWith(buildId + '/')) {
      throw new ConflictException('请选择有制品的成功 Web 构建。');
    }
    const root = process.env.FORGEKIT_ARTIFACT_DIR;
    if (!root || !isAbsolute(root)) throw new ServiceUnavailableException('尚未配置部署制品存储。');
    await this.repository.auditAnalysis(projectId, buildId, actor);
    try {
      const directory = await checkedPath(root, build.artifactKey, true);
      const result = await analyzeDirectory(directory);
      // 静态模板的产物已不含源码清单。仅在已知模板构建时补充注册表信息，外部快照不推测模板。
      if (!build.sourceRef.startsWith(DEPLOY_SOURCE_PREFIX) && result.detection.reasons.includes('no_manifest_static_index')) {
        const template = getProjectTemplate(build.template);
        if (template) result.detection.frameworks = [...template.stack];
      }
      return DeployAnalysisSchema.parse(result);
    } catch { throw new ServiceUnavailableException('无法读取或识别部署制品，请检查快照和文件权限。'); }
  }
  async analyze(projectId: string, buildId: string, auth: ProjectAuthContext) {
    return this.analysis(projectId, buildId, await this.authorize(projectId, auth, 'deploy:manage'));
  }
  async applyRecommendation(projectId: string, targetId: string, buildId: string, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:manage');
    const target = await this.requireTarget(projectId, targetId);
    const { preview } = await this.analysis(projectId, buildId, actor);
    try {
      await this.repository.applyRecommendation(target, actor, preview.mode, preview.config);
      return serializeTarget(await this.requireTarget(projectId, targetId));
    } catch (error) { throw deployHttpError(error); }
  }
  async planSetup(projectId: string, targetId: string, mirror: HostSetupMirror, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:manage');
    this.encryptionKey().fill(0);
    const target = await this.requireTarget(projectId, targetId);
    await this.repository.auditHostSetup(projectId, targetId, actor, 'host_setup_planned');
    return this.queue.planSetup({ projectId, targetId, targetVersion: target.updatedAt.toISOString(), mirror }, actor);
  }
  async setup(projectId: string, targetId: string, input: HostSetupExecuteRequest, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:manage');
    this.encryptionKey().fill(0);
    const target = await this.requireTarget(projectId, targetId);
    const { mirror, planToken } = input;
    const planHash = await this.queue.takePlan({ projectId, targetId, targetVersion: target.updatedAt.toISOString(), mirror }, actor, planToken);
    const jobs = new HostSetupRepository(this.database.db);
    let job;
    try { job = await jobs.create(projectId, targetId, actor, target.updatedAt); }
    catch (error) {
      if (error instanceof HostSetupConflictError) throw new ConflictException('目标忙碌或已变更，请重新查看计划。');
      throw error;
    }
    try { await this.queue.enqueueSetup({ jobId: job.id, mirror, planHash }); }
    catch (error) {
      try { await jobs.transition(job.id, 'pending', 'failed', undefined, 'host_setup_enqueue_failed'); }
      catch (transition) { if (!(transition instanceof HostSetupConflictError)) throw transition; }
      throw error;
    }
    return serializeHostSetupJob(job);
  }
  async setupStatus(projectId: string, jobId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:manage', true);
    const row = await new HostSetupRepository(this.database.db).get(jobId);
    if (!row || row.projectId !== projectId) throw new NotFoundException('主机准备任务不存在。');
    return serializeHostSetupJob(row);
  }
  async setupLogs(projectId: string, jobId: string, seq: number, limit: number, auth: ProjectAuthContext) {
    await this.setupStatus(projectId, jobId, auth);
    return (await new HostSetupLogRepository(this.database.db).listSince(jobId, seq, limit))
      .map(row => HostSetupLogEventSchema.parse({ ...row, ts: row.ts.toISOString() }));
  }
  async timeoutDefaults(projectId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:read');
    return this.queue.timeoutDefaults();
  }
  async listTargets(projectId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:read');
    return (await this.repository.listTargets(projectId)).map(serializeTarget);
  }
  async saveTarget(projectId: string, targetId: string | undefined, input: DeployTargetCreate | DeployTargetUpdate, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:manage');
    const id = targetId ?? randomUUID();
    const { privateKey, ...metadata } = input;
    if ((input.mode === 'compose' && input.config?.imageRef) ||
        (input.mode === 'container' && input.config?.frontendService) ||
        (input.config && (!input.mode || input.mode === 'static'))) throw new BadRequestException('部署模式与配置不匹配。');
    const key = this.encryptionKey();
    let encrypted: string | undefined;
    try {
      if (privateKey !== undefined) {
        try { requireUnencryptedPrivateKey(privateKey); }
        catch { throw new BadRequestException('请使用有效的专用无口令 SSH 私钥。'); }
        encrypted = encryptDeployKey(privateKey.endsWith('\n') ? privateKey : privateKey + '\n', key, projectId, id);
      }
    } finally { key.fill(0); }
    try {
      await this.repository.saveTarget(projectId, id, actor, metadata, encrypted, !targetId);
      return serializeTarget((await this.repository.target(projectId, id))!);
    } catch (error) { throw deployHttpError(error); }
  }
  private async requireTarget(projectId: string, targetId: string) {
    const target = await this.repository.target(projectId, targetId);
    if (!target || target.disabledAt) throw new NotFoundException('部署目标不存在。');
    return target;
  }
  async preflight(projectId: string, targetId: string, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:run');
    this.encryptionKey().fill(0);
    this.queue.requireConfigured();
    const target = await this.requireTarget(projectId, targetId);
    await this.repository.auditPreflight(projectId, target.id, actor);
    return this.queue.preflight(projectId, target.id);
  }
  async releases(projectId: string, targetId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:read');
    const target = await this.requireTarget(projectId, targetId);
    return (await this.repository.retained(target.id)).map(serializeDeployment);
  }
  async removeTarget(projectId: string, targetId: string, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, 'deploy:manage');
    try { await this.repository.removeTarget(projectId, targetId, actor); }
    catch (error) { throw deployHttpError(error); }
  }
  async list(projectId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:read');
    return (await this.repository.list(projectId)).map(serializeDeployment);
  }
  async get(projectId: string, id: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, 'deploy:read');
    const row = await this.repository.get(id);
    if (!row || row.projectId !== projectId) throw new NotFoundException('部署记录不存在。');
    return serializeDeployment(row);
  }
  async trigger(projectId: string, buildId: string, deployTargetId: string, auth: ProjectAuthContext, rollbackOf?: string) {
    const actor = await this.authorize(projectId, auth, 'deploy:run');
    this.encryptionKey().fill(0); this.queue.requireConfigured();
    let row;
    try { row = await this.repository.create({ projectId, buildId, deployTargetId, actor, rollbackOf }); }
    catch (error) { throw deployHttpError(error); }
    try { await this.queue.enqueue(row.id); }
    catch (error) {
      try { await this.repository.transition(row.id, 'pending', 'failed', 'deploy_queue_enqueue_failed'); }
      catch (transition) { if (!(transition instanceof DeployConflictError)) throw transition; }
      throw error;
    }
    return serializeDeployment(row);
  }
  async rollback(projectId: string, id: string, auth: ProjectAuthContext) {
    const previous = await this.get(projectId, id, auth);
    return this.trigger(projectId, previous.buildId, previous.deployTargetId, auth, id);
  }
  async logs(projectId: string, id: string, seq: number, limit: number, auth: ProjectAuthContext) {
    await this.get(projectId, id, auth);
    return (await new DeployLogRepository(this.database.db).listSince(id, seq, limit))
      .map(row => DeployLogEventSchema.parse({ ...row, ts: row.ts.toISOString() }));
  }
}
function deployHttpError(error: unknown) {
  if (error instanceof DeployConflictError) return new ConflictException('目标忙碌、连接信息不可迁移、构建不可用或版本已不在保留范围，请刷新后重试。');
  if (error instanceof DeployNotFoundError) return new NotFoundException('部署目标不存在。');
  return error;
}
export function serializeTarget(row: DeployTargetRow) {
  // Explicit allowlist: never spread a secret-bearing row into API output.
  return DeployTargetSchema.parse({ id: row.id, projectId: row.projectId, kind: row.kind, name: row.name,
    host: row.host, port: row.port, username: row.username, hostKey: row.hostKey, basePath: row.basePath,
    mode: row.mode, config: row.config, retention: row.retention, proxyListen: row.proxyListen ?? null,
    timeouts: row.timeouts ?? null, mirrors: row.mirrors ?? null,
    currentReleaseId: row.currentReleaseId, disabledAt: row.disabledAt?.toISOString() ?? null,
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
}
export function serializeDeployment(row: DeploymentRow) {
  // 截止时间只供 Worker 恢复失联任务使用，保持公开部署记录与 SSE 的响应兼容。
  const { deadlineAt, ...deployment } = row;
  return DeploymentSchema.parse({ ...deployment, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null, finishedAt: row.finishedAt?.toISOString() ?? null });
}
