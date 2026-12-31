import 'reflect-metadata';
import { LOCAL_ADMIN_ID } from '../src/project-authorization';
import type { ProjectAuthContext } from '../src/project-auth-context';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalFsArtifactStore } from '@forgekit/artifact-store';
import { BuildRepository, HostSetupRepository, HostSetupLogRepository, HostSetupConflictError } from '@forgekit/db';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException, Module, NotFoundException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DeployRepository, DeployConflictError, decryptDeployKey, type DeploymentRow, type DeployTargetRow } from '@forgekit/db';
import { canAccessProject, type ProjectPermission } from '@forgekit/identity-core';
import { DeploysController } from '../src/deploys.controller';
import { DeploysService } from '../src/deploys.service';
import { DeployQueueService } from '../src/deploy-queue.service';
import { DatabaseService } from '../src/database.service';
import { ProjectsService } from '../src/projects.service';
import { InvitationRateLimiter } from '../src/invitation-rate-limiter';
import { ProjectApiGuard } from '../src/project-api.guard';
import { AuthService } from '../src/auth.service';
const projectId = randomUUID(), targetId = randomUUID(), actorId = randomUUID(), buildId = randomUUID();
const now = new Date(), key = randomBytes(32);
const privateKey = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const input = { name: '站点', host: 'example.com', port: 22, username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/forgekit', retention: 5 };
const target: DeployTargetRow = { ...input, id: targetId, projectId, kind: 'ssh', encryptedPrivateKey: 'encrypted-secret', currentReleaseId: null,
  mode: 'static', config: null, proxyListen: null, timeouts: null, mirrors: null, cloudProvider: null, cloudAccountId: null, cloudRegion: null, cloudInstanceId: null,
  disabledAt: null, createdBy: actorId, createdAt: now, updatedAt: now };
const job: DeploymentRow = { id: randomUUID(), projectId, buildId, deployTargetId: targetId, environmentId: randomUUID(), status: 'pending', action: 'deploy',
  mode: 'static', config: null, deadlineAt: null,
  releaseId: randomUUID(), rollbackOf: null, triggeredBy: actorId, retained: false, errorMessage: null, startedAt: null, finishedAt: null, createdAt: now, updatedAt: now };
const save = vi.spyOn(DeployRepository.prototype, 'saveTarget'), getTarget = vi.spyOn(DeployRepository.prototype, 'target');
const listTargets = vi.spyOn(DeployRepository.prototype, 'listTargets'), remove = vi.spyOn(DeployRepository.prototype, 'removeTarget');
const create = vi.spyOn(DeployRepository.prototype, 'create'), get = vi.spyOn(DeployRepository.prototype, 'get'), transition = vi.spyOn(DeployRepository.prototype, 'transition');
const auditPreflight = vi.spyOn(DeployRepository.prototype, 'auditPreflight');
const retained = vi.spyOn(DeployRepository.prototype, 'retained');
const planSetup = vi.fn(), takePlan = vi.fn(), enqueueSetup = vi.fn(), timeoutDefaults = vi.fn();
const preflight = vi.fn(), enqueue = vi.fn(), requireConfigured = vi.fn(), consume = vi.fn();
@Module({ controllers: [DeploysController], providers: [DeploysService, ProjectApiGuard,
  { provide: DatabaseService, useValue: { db: {} } },
  { provide: ProjectsService, useValue: {
    ensureLocalAdmin: vi.fn(), findUserId: async () => actorId,
    findById: async (id: string, auth: ProjectAuthContext, permission: ProjectPermission) => {
      if (id !== projectId || (auth.mode === 'oidc' && auth.subject === 'outsider')) throw new NotFoundException();
      if (auth.mode === 'oidc' && !canAccessProject(auth.subject, permission)) throw new ForbiddenException(); return { id };
    },
  } }, { provide: DeployQueueService, useValue: { enqueue, requireConfigured, preflight, planSetup, takePlan, enqueueSetup, timeoutDefaults } },
  { provide: InvitationRateLimiter, useValue: { consume } },
  { provide: AuthService, useValue: { authenticate: async (header?: string) => {
    const subject = header?.replace('Bearer ', ''); if (!subject) throw new UnauthorizedException(); return { issuer: 'https://issuer.example', subject };
  } } },
] }) class TestApp {}
let app: INestApplication, base: string;
const request = (path: string, method = 'GET', body?: unknown, role: string | null = 'owner') => fetch(base + path, { method,
  headers: { ...(role ? { authorization: 'Bearer ' + role } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
beforeAll(async () => {
  vi.stubEnv('AUTH_MODE', 'oidc'); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('OIDC_ISSUER', 'https://issuer.example');
  vi.stubEnv('OIDC_API_AUDIENCE', 'forgekit-api'); vi.stubEnv('OIDC_JWKS_URL', 'https://issuer.example/jwks');
  vi.stubEnv('FORGEKIT_DEPLOY_ENCRYPTION_KEY', key.toString('hex'));
  app = await NestFactory.create(TestApp, { logger: false }); await app.listen(0, '127.0.0.1'); base = `${await app.getUrl()}/api/v1/projects/${projectId}`;
});
afterAll(async () => { await app.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.clearAllMocks(); save.mockResolvedValue(undefined); getTarget.mockResolvedValue(target); listTargets.mockResolvedValue([target]);
  remove.mockResolvedValue(undefined); create.mockResolvedValue(job); get.mockResolvedValue(job); transition.mockResolvedValue(undefined);
  enqueue.mockResolvedValue(undefined); requireConfigured.mockReturnValue(undefined);
});
const local = { mode: 'local' } as const;
describe('B12 authorized deploy APIs', () => {
  it('本机管理员管理目标、预检、发布和回滚，保留任务归属', async () => {
    const service = app.get(DeploysService);
    await service.listTargets(projectId, local);
    await service.saveTarget(projectId, undefined, { ...input, privateKey }, local);
    expect(save.mock.calls[0]?.[2]).toBe(LOCAL_ADMIN_ID);
    auditPreflight.mockResolvedValueOnce(undefined);
    await service.preflight(projectId, targetId, local);
    expect(auditPreflight).toHaveBeenCalledWith(projectId, targetId, LOCAL_ADMIN_ID);
    await service.trigger(projectId, buildId, targetId, local);
    await service.rollback(projectId, job.id, local);
    expect(create).toHaveBeenCalledWith({ projectId, buildId, deployTargetId: targetId, actor: LOCAL_ADMIN_ID, rollbackOf: undefined });
    expect(create).toHaveBeenCalledWith({ projectId, buildId, deployTargetId: targetId, actor: LOCAL_ADMIN_ID, rollbackOf: job.id });
    expect(enqueue).toHaveBeenCalledTimes(2);
    await service.removeTarget(projectId, targetId, local);
    expect(remove).toHaveBeenCalledWith(projectId, targetId, LOCAL_ADMIN_ID);
    expect(consume).toHaveBeenCalledTimes(5);
    expect(consume).toHaveBeenCalledWith('deploy-write', 'local', LOCAL_ADMIN_ID);
  });
  it('authenticates, denies viewer mutations, and hides outsiders', async () => {
    for (const [path, method, body] of [['/deploy-targets', 'POST', { ...input, privateKey }], ['/deployments', 'POST', { buildId, deployTargetId: targetId }], [`/deployments/${job.id}/rollback`, 'POST', undefined]] as const) {
      expect((await request(path, method, body, null)).status).toBe(401);
      expect((await request(path, method, body, 'viewer')).status).toBe(403);
      expect((await request(path, method, body, 'outsider')).status).toBe(404);
    }
    expect(save).not.toHaveBeenCalled(); expect(enqueue).not.toHaveBeenCalled();
  });
  it('encrypts private keys with per-target AAD and never serializes keys or blobs', async () => {
    const response = await request('/deploy-targets', 'POST', { ...input, privateKey }, 'editor'); expect(response.status).toBe(201);
    const call = save.mock.calls[0]!;
    expect(decryptDeployKey(call[4]!, key, projectId, call[1]).toString()).toBe(privateKey);
    for (const path of ['/deploy-targets']) {
      const text = await (await request(path, 'GET', undefined, 'viewer')).text();
      expect(text).not.toContain('encrypted-secret'); expect(text).not.toContain('PrivateKey'); expect(text).not.toContain(privateKey);
    }
    expect(await response.text()).not.toContain('encrypted-secret'); expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('edits without replacing a key and permits target removal without deleting history', async () => {
    expect((await request('/deploy-targets/' + targetId, 'PATCH', input)).status).toBe(200);
    expect(save.mock.calls[0]![4]).toBeUndefined();
    expect((await request('/deploy-targets/' + targetId, 'DELETE')).status).toBe(204);
    expect(remove).toHaveBeenCalledWith(projectId, targetId, actorId);
  });
  it('rejects bad input, missing encryption, busy targets and cross-project records', async () => {
    for (const body of [{ ...input, hostKey: '', privateKey }, { ...input, username: 'root', privateKey }, { ...input, privateKey: 'raw-invalid-secret' }]) expect((await request('/deploy-targets', 'POST', body)).status).toBe(400);
    save.mockRejectedValueOnce(new DeployConflictError()); expect((await request('/deploy-targets/' + targetId, 'PATCH', input)).status).toBe(409);
    vi.stubEnv('FORGEKIT_DEPLOY_ENCRYPTION_KEY', '');
    expect((await request('/deploy-targets', 'POST', { ...input, privateKey })).status).toBe(503);
    vi.stubEnv('FORGEKIT_DEPLOY_ENCRYPTION_KEY', key.toString('hex'));
    get.mockResolvedValueOnce({ ...job, projectId: randomUUID() });
    expect((await request('/deployments/' + job.id)).status).toBe(404);
  });
  it('queues identifier-only jobs and creates a separate audited rollback operation', async () => {
    const response = await request('/deployments', 'POST', { buildId, deployTargetId: targetId }); expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith({ projectId, buildId, deployTargetId: targetId, actor: actorId, rollbackOf: undefined });
    expect(enqueue).toHaveBeenCalledWith(job.id);
    expect((await request(`/deployments/${job.id}/rollback`, 'POST')).status).toBe(201);
    expect(create).toHaveBeenLastCalledWith({ projectId, buildId, deployTargetId: targetId, actor: actorId, rollbackOf: job.id });
    expect((await request(`/deployments/${job.id}/rollback`, 'POST', { command: 'injection' })).status).toBe(400);
    create.mockRejectedValueOnce(new DeployConflictError()); expect((await request('/deployments', 'POST', { buildId, deployTargetId: targetId })).status).toBe(409);
  });
});

describe('V1 多栈部署', () => {
  it('项目成员和本机管理员可读取默认超时，内部任务截止时间不对外公开', async () => {
    const defaults = { upload: 300, build: 2200, pull: 600, start: 120, health: 120 };
    timeoutDefaults.mockResolvedValue(defaults);
    const path = '/deploy-timeout-defaults';
    expect((await request(path, 'GET', undefined, null)).status).toBe(401);
    expect((await request(path, 'GET', undefined, 'outsider')).status).toBe(404);
    expect(timeoutDefaults).not.toHaveBeenCalled();
    const response = await request(path, 'GET', undefined, 'viewer');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(defaults);
    expect(await app.get(DeploysService).timeoutDefaults(projectId, local)).toEqual(defaults);
    get.mockResolvedValueOnce({ ...job, status: 'running', deadlineAt: new Date() });
    const active = await request('/deployments/' + job.id);
    expect(active.status).toBe(200);
    expect(await active.json()).not.toHaveProperty('deadlineAt');
  });
  it('创建目标并更新超时、镜像源，区分省略和清空', async () => {
    const settings = { timeouts: { build: 3000, pull: 800 }, mirrors: { preset: 'custom', urls: { npm: 'https://registry.example.com' } } } as const;
    getTarget.mockResolvedValueOnce({ ...target, mode: 'compose', ...settings });
    const created = await request('/deploy-targets', 'POST', { ...input, mode: 'compose', privateKey, ...settings });
    expect(created.status).toBe(201);
    expect(save.mock.calls[0]?.[3]).toMatchObject(settings);
    expect(await created.json()).toMatchObject(settings);
    for (const patch of [{}, { mirrors: { preset: 'china' } }, { timeouts: null, mirrors: null }] as const) {
      const expected = { ...settings, ...patch };
      getTarget.mockResolvedValueOnce({ ...target, mode: 'compose', ...expected });
      const updated = await request('/deploy-targets/' + targetId, 'PATCH', { ...input, mode: 'compose', ...patch });
      expect(updated.status).toBe(200);
      expect(save.mock.calls.at(-1)?.[3]).toEqual({ ...input, mode: 'compose', ...patch });
      expect(await updated.json()).toMatchObject(expected);
    }
  });
  it('拒绝非法阶段预算和不安全的镜像源，错误只给出格式要求', async () => {
    for (const [setting, hint] of [[{ timeouts: { build: 7201 } }, 'timeouts.build'],
      [{ timeouts: { health: 3.5 } }, 'timeouts.health'], [{ timeouts: { arbitrary: 55 } }, '阶段'],
      [{ mirrors: { preset: 'custom', urls: { npm: 'https://private:value@example.org' } } }, '镜像源'],
      [{ mirrors: { preset: 'custom', urls: { pip: 'https://example.org;echo danger' } } }, '镜像源']] as const) {
      const data = { ...input, mode: 'container', ...setting };
      for (const response of [await request('/deploy-targets', 'POST', { ...data, privateKey }),
        await request('/deploy-targets/' + targetId, 'PATCH', data)]) {
        expect(response.status).toBe(400);
        const message = await response.text();
        expect(message).toContain(hint);
        expect(message).not.toMatch(/private:value|danger|PRIVATE KEY/);
      }
    }
    expect(save).not.toHaveBeenCalled();
  });
  it('创建、读取和编辑代理监听地址，区分省略与显式清空', async () => {
    const path = '/deploy-targets/' + targetId;
    const mode = 'container', proxyListen = '127.0.0.1:18090';
    const configured = { ...target, mode, proxyListen } as const;
    getTarget.mockResolvedValueOnce(configured);
    const created = await request('/deploy-targets', 'POST', { ...input, mode, privateKey, proxyListen });
    expect(created.status).toBe(201);
    expect(save.mock.calls[0]?.[3]).toMatchObject({ proxyListen });
    expect(await created.json()).toMatchObject({ proxyListen });
    listTargets.mockResolvedValueOnce([configured]);
    expect(await (await request('/deploy-targets')).json()).toMatchObject([{ proxyListen }]);

    for (const [patch, expected] of [[{}, proxyListen], [{ proxyListen: '[::1]:18091' }, '[::1]:18091'],
      [{ proxyListen: '' }, null], [{ proxyListen: null }, null]] as const) {
      getTarget.mockResolvedValueOnce({ ...configured, proxyListen: expected });
      const response = await request(path, 'PATCH', { ...input, mode, ...patch });
      expect(response.status).toBe(200);
      const metadata = save.mock.calls.at(-1)?.[3];
      if ('proxyListen' in patch) expect(metadata).toMatchObject({ proxyListen: expected });
      else expect(metadata).not.toHaveProperty('proxyListen');
      expect(await response.json()).toMatchObject({ proxyListen: expected });
    }
  });
  it('拒绝非法监听地址及只读成员的修改，均不写入仓库', async () => {
    const path = '/deploy-targets/' + targetId;
    const body = { ...input, mode: 'container', proxyListen: '127.0.0.1:18090; include bad' };
    expect((await request('/deploy-targets', 'POST', { ...body, privateKey })).status).toBe(400);
    expect((await request(path, 'PATCH', body)).status).toBe(400);
    expect((await request(path, 'PATCH', { ...body, proxyListen: '127.0.0.1:18090' }, 'viewer')).status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });
  it('校验模式与配置，目标响应只返回公开配置', async () => {
    const path = '/deploy-targets/' + targetId;
    for (const value of [{ mode: 'shell' }, { mode: 'compose', config: { composeFile: '../../etc/passwd' } },
      { mode: 'container', config: { healthPath: '/health;id' } }, { mode: 'compose', config: { imageRef: 'nginx' } }]) {
      expect((await request(path, 'PATCH', { ...input, ...value })).status).toBe(400);
    }
    getTarget.mockResolvedValueOnce({ ...target, mode: 'container', config: null });
    const result = await request(path, 'PATCH', { ...input, mode: 'container', config: { imageRef: 'demo:1' } });
    expect(result.status).toBe(200);
    expect(save.mock.calls[0]?.[3]).toMatchObject({ mode: 'container', config: { imageRef: 'demo:1', healthPath: '/health' } });
    const body = await result.json();
    expect(body).toMatchObject({ mode: 'container' });
    expect(body).not.toHaveProperty('encryptedPrivateKey');
  });
  it('预检复用发布权限和限流，审计后只将标识发送到队列', async () => {
    const path = '/deploy-targets/' + targetId + '/preflight';
    auditPreflight.mockResolvedValue(undefined);
    preflight.mockResolvedValue({ ok: false, errors: ['preflight_disk'] });
    expect((await request(path, 'POST', {}, 'viewer')).status).toBe(403);
    expect((await request(path, 'POST', { host: 'example.org' })).status).toBe(400);
    expect(preflight).not.toHaveBeenCalled();
    const response = await request(path, 'POST', {}, 'editor');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, errors: ['preflight_disk'] });
    expect(consume).toHaveBeenCalledWith('deploy-write', 'https://issuer.example', 'editor');
    expect(auditPreflight).toHaveBeenCalledWith(projectId, targetId, actorId);
    expect(preflight).toHaveBeenCalledWith(projectId, targetId);
  });
  it('保留版本按项目和目标隔离，允许只读成员查看', async () => {
    const path = '/deploy-targets/' + targetId + '/releases';
    retained.mockResolvedValue([{ ...job, retained: true, status: 'succeeded' }]);
    getTarget.mockResolvedValueOnce(null);
    expect((await request(path)).status).toBe(404);
    expect(retained).not.toHaveBeenCalled();
    expect(await (await request(path, 'GET', undefined, 'viewer')).json()).toMatchObject([{ id: job.id }]);
    expect(getTarget).toHaveBeenCalledWith(projectId, targetId);
    expect(retained).toHaveBeenCalledWith(targetId);
  });
});

describe('V1-3 技术栈与环境准备', () => {
  const path = '/deploy-targets/' + targetId, setup = path + '/setup';
  const planToken = randomUUID(), planHash = 'f'.repeat(64);
  const confirm = { mirror: 'aliyun', confirmed: true, planToken };
  const row = { id: randomUUID(), projectId, deployTargetId: targetId, status: 'pending' as const, distro: null, errorCode: null,
    startedAt: null, finishedAt: null, updatedAt: now, createdAt: now };
  const status = '/host-setup-jobs/' + row.id;
  const apply = vi.spyOn(DeployRepository.prototype, 'applyRecommendation').mockResolvedValue(undefined);
  const readBuild = vi.spyOn(BuildRepository.prototype, 'get');
  const audit = vi.spyOn(DeployRepository.prototype, 'auditAnalysis').mockResolvedValue(undefined);
  const auditPlan = vi.spyOn(DeployRepository.prototype, 'auditHostSetup').mockResolvedValue(undefined);
  const start = vi.spyOn(HostSetupRepository.prototype, 'create').mockResolvedValue(row);
  const lookup = vi.spyOn(HostSetupRepository.prototype, 'get').mockResolvedValue(row);
  const failed = vi.spyOn(HostSetupRepository.prototype, 'transition').mockResolvedValue(undefined);
  const list = vi.spyOn(HostSetupLogRepository.prototype, 'listSince');
  it('本机准备计划、执行和任务日志仍绑定主体和轮询配额', async () => {
    const service = app.get(DeploysService);
    planSetup.mockResolvedValueOnce({ planToken, distro: 'debian' });
    takePlan.mockResolvedValueOnce(planHash);
    list.mockResolvedValueOnce([]);
    await service.planSetup(projectId, targetId, 'aliyun', local);
    expect(auditPlan).toHaveBeenCalledWith(projectId, targetId, LOCAL_ADMIN_ID, 'host_setup_planned');
    await service.setup(projectId, targetId, { mirror: 'aliyun', confirmed: true, planToken }, local);
    expect(takePlan).toHaveBeenCalledWith(expect.objectContaining({ targetId }), LOCAL_ADMIN_ID, planToken);
    expect(start).toHaveBeenCalledWith(projectId, targetId, LOCAL_ADMIN_ID, now);
    await service.setupLogs(projectId, row.id, 0, 10, local);
    expect(consume).toHaveBeenCalledWith('runtime-poll', 'local', LOCAL_ADMIN_ID);
  });
  it('仅限管理成员，拒绝额外路径、镜像地址、未确认命令和无效游标', async () => {
    for (const [url, data] of [['/deployments/analyze', { buildId }], [path + '/apply-recommendation', { buildId }],
      [setup + '/plan', {}], [setup, confirm], [status, undefined], [status + '/logs', undefined]] as const) {
      expect((await request(url, data ? 'POST' : 'GET', data, 'viewer')).status).toBe(403);
    }
    for (const [url, data] of [['/deployments/analyze', { buildId, directory: '/etc' }], [path + '/apply-recommendation', { buildId, config: {} }],
      [setup + '/plan', { mirror: 'https://example.org' }], [setup, { ...confirm, confirmed: false }], [setup, { confirmed: true }],
      [setup, { ...confirm, command: 'pwd' }]] as const) {
      expect((await request(url, 'POST', data)).status).toBe(400);
    }
    expect((await request(status + '/logs?seq=-1')).status).toBe(400);
    expect(start).not.toHaveBeenCalled();
    expect(readBuild).not.toHaveBeenCalled();
  });
  it('分析真实封存目录，应用服务器重新计算的推荐，保留 SSH 密钥并隔离项目', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stack-api-'));
    const source = await mkdtemp(join(tmpdir(), 'stack-source-'));
    try {
      vi.stubEnv('FORGEKIT_ARTIFACT_DIR', dir);
      await writeFile(join(source, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      await writeFile(join(source, '.dockerignore'), 'internal-private-content');
      const artifact = await new LocalFsArtifactStore(dir).put(buildId, source, new AbortController().signal);
      const build = { id: buildId, projectId, status: 'succeeded', target: 'h5', artifactKey: artifact.key,
        artifactSha256: artifact.sha256, sourceRef: 'deploy:source:' + randomUUID() } as NonNullable<Awaited<ReturnType<BuildRepository['get']>>>;
      readBuild.mockResolvedValueOnce({ ...build, projectId: randomUUID() }).mockResolvedValueOnce({ ...build, status: 'failed' }).mockResolvedValue(build);
      const analyze = () => request('/deployments/analyze', 'POST', { buildId });
      expect((await analyze()).status).toBe(404);
      expect((await analyze()).status).toBe(409);
      const result = await analyze();
      expect(result.status).toBe(200);
      const body = await result.json();
      expect(body).toMatchObject({ detection: { frameworks: ['go'] }, preview: { mode: 'container', config: { containerPort: 8080 } } });
      expect(JSON.stringify(body)).not.toContain('internal-private-content');
      expect(audit).toHaveBeenCalledWith(projectId, buildId, actorId);
      const applied = await request(path + '/apply-recommendation', 'POST', { buildId });
      expect(applied.status).toBe(200);
      expect(apply).toHaveBeenCalledWith(target, actorId, 'container', expect.objectContaining({ containerPort: 8080 }));
      expect(save).not.toHaveBeenCalled();
      expect(await applied.text()).not.toContain('encrypted-secret');
      await app.get(DeploysService).applyRecommendation(projectId, targetId, buildId, local);
      expect(audit).toHaveBeenCalledWith(projectId, buildId, LOCAL_ADMIN_ID);
      expect(apply).toHaveBeenCalledWith(target, LOCAL_ADMIN_ID, 'container', expect.any(Object));
    } finally { await Promise.all([dir, source].map(d => rm(d, { recursive: true, force: true }))); }
  });
  it('计划只读，凭证绑定操作者与目标版本，执行入队失败时归位', async () => {
    planSetup.mockResolvedValue({ planToken, distro: 'debian' });
    expect((await request(setup + '/plan', 'POST', { mirror: 'aliyun' })).status).toBe(200);
    expect(auditPlan).toHaveBeenCalledWith(projectId, targetId, actorId, 'host_setup_planned');
    expect(start).not.toHaveBeenCalled();
    takePlan.mockResolvedValue(planHash);
    const response = await request(setup, 'POST', confirm);
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ id: row.id, status: 'pending' });
    expect(takePlan).toHaveBeenCalledWith({ projectId, targetId, mirror: 'aliyun', targetVersion: now.toISOString() }, actorId, planToken);
    expect(enqueueSetup).toHaveBeenCalledWith({ jobId: row.id, mirror: 'aliyun', planHash });
    start.mockRejectedValueOnce(new HostSetupConflictError());
    expect((await request(setup, 'POST', confirm)).status).toBe(409);
    enqueueSetup.mockRejectedValueOnce(new Error('private-error'));
    const error = await request(setup, 'POST', confirm);
    expect(error.status).toBe(500);
    expect(await error.text()).not.toContain('private-error');
    expect(failed).toHaveBeenCalledWith(row.id, 'pending', 'failed', undefined, 'host_setup_enqueue_failed');
  });
  it('按项目授权状态与增量日志，轮询单独限流', async () => {
    lookup.mockResolvedValueOnce({ ...row, projectId: randomUUID() });
    expect((await request(status + '/logs')).status).toBe(404);
    expect(list).not.toHaveBeenCalled();
    expect((await request(status)).status).toBe(200);
    list.mockResolvedValue([{ jobId: row.id, seq: 3, content: '完成', stream: 'system', ts: now }]);
    expect(await (await request(status + '/logs?seq=2&limit=1')).json()).toMatchObject([{ seq: 3, ts: now.toISOString() }]);
    expect(list).toHaveBeenCalledWith(row.id, 2, 1);
    expect(consume).toHaveBeenCalledWith('runtime-poll', 'https://issuer.example', 'owner');
  });
});
