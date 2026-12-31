import 'reflect-metadata';
import { LOCAL_ADMIN_ID } from '../src/project-authorization';
import type { ProjectAuthContext } from '../src/project-auth-context';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException, Module, NotFoundException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CloudAccountRepository, DeployRepository, decryptCloudAccount, decryptDeployKey, encryptCloudAccount, type CloudAccountRow, type DeployTargetRow } from '@forgekit/db';
import { canAccessProject, type ProjectPermission } from '@forgekit/identity-core';
import { CloudController } from '../src/cloud.controller';
import { CloudService } from '../src/cloud.service';
import { DatabaseService } from '../src/database.service';
import { ProjectsService } from '../src/projects.service';
import { InvitationRateLimiter } from '../src/invitation-rate-limiter';
import { ProjectApiGuard } from '../src/project-api.guard';
import { AuthService } from '../src/auth.service';
import { CloudProviderRegistry, createDefaultCloudProviderRegistry, type CloudFetch } from '@forgekit/cloud-providers';

const projectId = randomUUID(), accountId = randomUUID(), actorId = randomUUID(), targetId = randomUUID();
const now = new Date(), key = randomBytes(32);
const credentials = { accessKeyId: 'AKIDEXAMPLE123456', secretAccessKey: 'my-secret-key' };
const privateKey = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const confidential = { name: '导入主机', username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/forgekit', retention: 5, privateKey };
const row: CloudAccountRow = { id: accountId, projectId, provider: 'jdcloud-lavm', name: '我的京东云', defaultRegion: 'cn-north-1', encryptedCredentials: encryptCloudAccount(JSON.stringify(credentials), key, projectId, accountId), createdBy: actorId, createdAt: now, updatedAt: now };
const target: DeployTargetRow = { ...confidential, id: targetId, projectId, kind: 'ssh', host: '1.2.3.4', port: 22,
  mode: 'static', config: null, proxyListen: null, timeouts: null, mirrors: null, encryptedPrivateKey: 'enc', currentReleaseId: null, disabledAt: null,
  cloudProvider: 'jdcloud-lavm', cloudAccountId: accountId, cloudRegion: 'cn-north-1', cloudInstanceId: 'i-abc',
  createdBy: actorId, createdAt: now, updatedAt: now };

const mockFetch: CloudFetch = async (url) => {
  if (url.includes('/instances/i-abc')) {
    return ok({ result: { instance: { instanceId: 'i-abc', instanceName: 'web-1', regionId: 'cn-north-1', status: 'running', publicIpAddress: '1.2.3.4', innerIpAddress: '10.0.0.4', createdTime: '2026-01-01T00:00:00Z' } } });
  }
  if (url.includes('/instances?') && url.includes('pageSize=100')) {
    return ok({ result: { instances: [{ instanceId: 'i-abc', instanceName: 'web-1', regionId: 'cn-north-1', status: 'running', publicIpAddress: '1.2.3.4', innerIpAddress: '10.0.0.4', createdTime: '2026-01-01T00:00:00Z' }], totalCount: 1 } });
  }
  if (url.includes('/instances?') && url.includes('pageSize=1')) return ok({ result: { instances: [], totalCount: 0 } });
  if (url.includes('/firewallRule?')) return ok({ result: { firewallRules: [{ ruleId: 'fw-1', ruleProtocol: 'TCP', port: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' }], totalCount: 1 } });
  if (url.endsWith('/firewallRule')) return ok({ result: { firewallId: 'fw-2' } });
  return ok({ result: {} });
};
const ok = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });

const fetchProvider = vi.fn(mockFetch);
const accounts = vi.spyOn(CloudAccountRepository.prototype, 'list');
const getAccount = vi.spyOn(CloudAccountRepository.prototype, 'get');
const createAccount = vi.spyOn(CloudAccountRepository.prototype, 'create');
const removeAccount = vi.spyOn(CloudAccountRepository.prototype, 'remove');
const audit = vi.spyOn(CloudAccountRepository.prototype, 'audit');
const saveTarget = vi.spyOn(DeployRepository.prototype, 'saveTarget');
const getTarget = vi.spyOn(DeployRepository.prototype, 'target');
const consume = vi.fn();

@Module({ controllers: [CloudController], providers: [CloudService, ProjectApiGuard,
  { provide: DatabaseService, useValue: { db: {} } },
  { provide: ProjectsService, useValue: {
    ensureLocalAdmin: vi.fn(), findUserId: async () => actorId,
    findById: async (id: string, auth: ProjectAuthContext, permission: ProjectPermission) => {
      if (id !== projectId || (auth.mode === 'oidc' && auth.subject === 'outsider')) throw new NotFoundException();
      if (auth.mode === 'oidc' && !canAccessProject(auth.subject, permission)) throw new ForbiddenException(); return { id };
    },
  } },
  { provide: InvitationRateLimiter, useValue: { consume } },
  { provide: CloudProviderRegistry, useValue: createDefaultCloudProviderRegistry({ fetch: fetchProvider }) },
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
  vi.clearAllMocks(); consume.mockResolvedValue(undefined);
  accounts.mockResolvedValue([row]); getAccount.mockResolvedValue(row); audit.mockResolvedValue(undefined);
  createAccount.mockImplementation(async (pid, id, actor, input) => ({ id, projectId: pid, provider: input.provider, name: input.name, defaultRegion: input.defaultRegion, encryptedCredentials: input.encryptedCredentials, createdBy: actor, createdAt: now, updatedAt: now }));
  removeAccount.mockResolvedValue(undefined); saveTarget.mockResolvedValue(undefined); getTarget.mockResolvedValue(target);
});

const local = { mode: 'local' } as const;
describe('云主机 API', () => {
  it('本机云账号、实例导入和防火墙写入使用同一审计身份', async () => {
    const service = app.get(CloudService);
    await service.createAccount(projectId, { provider: row.provider, name: row.name, credentials, defaultRegion: row.defaultRegion }, local);
    expect(createAccount.mock.calls[0]?.[2]).toBe(LOCAL_ADMIN_ID);
    expect(await service.listAccounts(projectId, local)).toHaveLength(1);
    await service.validateAccount(projectId, accountId, undefined, local);
    await service.listInstances(projectId, accountId, undefined, local);
    await service.importTarget(projectId, accountId, 'i-abc', undefined, { ...confidential, port: 22 }, local);
    expect(saveTarget.mock.calls[0]?.[2]).toBe(LOCAL_ADMIN_ID);
    await service.ensureFirewall(projectId, accountId, 'i-abc', undefined, [{ protocol: 'TCP', port: '443' }], local);
    expect(audit.mock.calls.map(call => call[1])).toEqual([LOCAL_ADMIN_ID, LOCAL_ADMIN_ID, LOCAL_ADMIN_ID]);
    await service.removeAccount(projectId, accountId, local);
    expect(removeAccount).toHaveBeenCalledWith(projectId, accountId, LOCAL_ADMIN_ID);
    expect(consume).toHaveBeenCalledTimes(5);
    expect(consume).toHaveBeenCalledWith('cloud-write', 'local', LOCAL_ADMIN_ID);
  });
  it('authenticates, denies viewer/outsider writes and hides the catalog from anonymous users', async () => {
    for (const [path, method, body] of [['/cloud-accounts', 'POST', { provider: 'jdcloud-lavm', name: 'x', defaultRegion: 'cn-north-1', credentials }], [`/cloud-accounts/${accountId}/validate`, 'POST', {}], [`/cloud-accounts/${accountId}/instances/i-abc/import-target`, 'POST', confidential]] as const) {
      expect((await request(path, method, body, null)).status).toBe(401);
      expect((await request(path, method, body, 'viewer')).status).toBe(403);
      expect((await request(path, method, body, 'outsider')).status).toBe(404);
    }
    expect((await request('/cloud-providers', 'GET', undefined, null)).status).toBe(401);
  });

  it.each([
    ['InvalidAccessKeyId', 'invalid_credentials', 400, '密钥 ID'],
    ['SignatureDoesNotMatch', 'signature_mismatch', 400, '成对'],
    ['AccessDenied', 'missing_permission', 403, 'IAM'],
    ['RequestTimeTooSkewed', 'clock_skew', 400, '时钟'],
    ['AccessKeyDisabled', 'key_expired_or_disabled', 400, '停用'],
    ['Throttling', 'rate_limited', 429, '降低'],
    ['InvalidRegion', 'region_or_service_not_enabled', 400, '地域'],
    ['InstanceNotFound', 'not_found', 404, '刷新'],
    ['InternalError', 'provider_error', 502, '错误码'],
    ['FirewallRuleLimitExceed', 'provider_error', 409, '配额'],
    ['Unavailable', 'network_unavailable', 503, '网络'],
  ] as const)('在账号校验接口区分 %s 并提供操作建议，不返回上游原文', async (code, reason, status, hint) => {
    const message = 'User: ' + credentials.accessKeyId + ' Authorization: ' + credentials.secretAccessKey;
    if (reason === 'network_unavailable') fetchProvider.mockRejectedValueOnce(new Error(message));
    else fetchProvider.mockResolvedValueOnce({
      ok: false, status: code === 'AccessDenied' ? 403 : 400,
      text: async () => JSON.stringify({ error: { code, message } }),
    });
    const response = await request(`/cloud-accounts/${accountId}/validate`, 'POST', {}, 'editor');
    expect(response.status).toBe(status);
    const body = await response.json();
    expect(body.cloudError).toEqual({ reason, provider: row.provider, action: 'lavm:describeInstances', providerCode: code });
    expect(body.message).toContain(hint);
    expect(body.message).toContain('京东云');
    expect(body.message).toContain('lavm:describeInstances');
    expect(JSON.stringify(body)).not.toMatch(/AKIDEXAMPLE|my-secret-key|Authorization|User:/);
    expect(audit).not.toHaveBeenCalled();
    expect(consume).toHaveBeenCalledWith('cloud-write', 'https://issuer.example', 'editor');
  });

  it('403 提取被拒绝的具体 IAM 动作，过滤夹带密钥的厂商错误码', async () => {
    fetchProvider.mockResolvedValueOnce({ ok: false, status: 403, text: async () => JSON.stringify({
      error: { code: 'Denied.' + credentials.accessKeyId, status: 403,
        message: 'User: ' + credentials.secretAccessKey + ' is not authorized to perform: lavm:describeInstance' },
    }) });
    const response = await request(`/cloud-accounts/${accountId}/instances`);
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.cloudError).toEqual({ reason: 'missing_permission', provider: row.provider,
      action: 'lavm:describeInstance', providerCode: 'HTTP 403' });
    expect(body.message).toContain('包含 lavm:describeInstance 的策略');
    expect(JSON.stringify(body)).not.toMatch(/AKIDEXAMPLE|my-secret-key|无效或无权限/);
  });

  it('按注册顺序列出三个轻量云厂商和通用 SSH', async () => {
    const response = await request('/cloud-providers'); expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.providers.map((p: { id: string }) => p.id)).toEqual(['jdcloud-lavm', 'tencent-lighthouse', 'aliyun-swas', 'generic-ssh']);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('encrypts credentials on create and returns only masked values', async () => {
    const response = await request('/cloud-accounts', 'POST', { provider: 'jdcloud-lavm', name: '账', defaultRegion: 'cn-north-1', credentials }, 'editor');
    expect(response.status).toBe(201);
    const text = await response.text();
    expect(text).not.toContain('my-secret-key'); expect(text).not.toContain('AKIDEXAMPLE123456');
    const call = createAccount.mock.calls[0]!;
    expect(decryptCloudAccount(call[3]!.encryptedCredentials, key, projectId, call[1]).toString()).toBe(JSON.stringify(credentials));
    const body = JSON.parse(text);
    expect(body.maskedCredentials.accessKeyId).toBe('AKID****3456');
    expect(body.maskedCredentials.secretAccessKey).toBe('********');
  });

  it.each([
    ['tencent-lighthouse', 'ap-shanghai', 'secretId', 'secretKey'],
    ['aliyun-swas', 'cn-shanghai', 'accessKeyId', 'accessKeySecret'],
  ])('根据 %s 的凭据元数据加密和掩码', async (provider, defaultRegion, idField, keyField) => {
    const values = { [idField]: 'TESTidentifier1234', [keyField]: 'example-secret' };
    const response = await request('/cloud-accounts', 'POST', { provider, name: '测试', defaultRegion, credentials: values });
    expect(response.status).toBe(201);
    expect((await response.json()).maskedCredentials).toEqual({ [idField]: 'TEST****1234', [keyField]: '********' });
    const call = createAccount.mock.calls[0]!;
    expect(decryptCloudAccount(call[3].encryptedCredentials, key, projectId, call[1]).toString()).toBe(JSON.stringify(values));
  });

  it('拒绝非发现型厂商、跨厂商地域和错误凭据字段，且不写入账号', async () => {
    const input = { provider: 'tencent-lighthouse', name: '测试', defaultRegion: 'ap-shanghai',
      credentials: { secretId: 'example-id', secretKey: 'example-secret' } };
    for (const change of [{ provider: 'generic-ssh' }, { provider: 'unknown' }, { defaultRegion: 'cn-hangzhou' },
      { credentials }, { credentials: { ...input.credentials, secretKey: '  ' } },
      { credentials: { ...input.credentials, secretAccessKey: 'wrong-secret' } }]) {
      const response = await request('/cloud-accounts', 'POST', { ...input, ...change });
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain('wrong-secret');
    }
    expect(createAccount).not.toHaveBeenCalled();
    expect((await request(`/cloud-accounts/${accountId}/instances?region=ap-shanghai`)).status).toBe(400);
    expect((await request(`/cloud-accounts/${accountId}/validate`, 'POST', { region: 'cn-hangzhou' })).status).toBe(400);
    expect(audit).not.toHaveBeenCalled();
  });

  it('validates a stored account against the provider and audits the action', async () => {
    const response = await request(`/cloud-accounts/${accountId}/validate`, 'POST', {}, 'editor');
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, provider: 'jdcloud-lavm', region: 'cn-north-1' });
    expect(audit).toHaveBeenCalledWith(projectId, actorId, { accountId, action: 'validated' });
  });

  it('lists instances through the adapter and returns only the normalized fields', async () => {
    const response = await request(`/cloud-accounts/${accountId}/instances?region=cn-north-1`);
    expect(response.status).toBe(200);
    expect((await response.json()).instances).toEqual([
      { instanceId: 'i-abc', name: 'web-1', region: 'cn-north-1', status: 'running', publicIp: '1.2.3.4', privateIp: '10.0.0.4', osName: null, cpu: null, memoryGb: null, diskGb: null, createdAt: '2026-01-01T00:00:00Z' },
    ]);
  });

  it('imports an instance as a deploy target using the public IP and cloud metadata', async () => {
    const response = await request(`/cloud-accounts/${accountId}/instances/i-abc/import-target?region=cn-north-1`, 'POST', confidential, 'editor');
    expect(response.status).toBe(201);
    const call = saveTarget.mock.calls[0]!;
    expect(decryptDeployKey(call[4]!, key, projectId, call[1]).toString()).toBe(privateKey);
    expect(call[6]).toEqual({ cloudProvider: 'jdcloud-lavm', cloudAccountId: accountId, cloudRegion: 'cn-north-1', cloudInstanceId: 'i-abc' });
    expect(call[3]).toMatchObject({ name: '导入主机', host: '1.2.3.4', username: 'deploy' });
    expect((await response.text())).not.toContain(privateKey);
    expect(audit).toHaveBeenCalledWith(projectId, actorId, expect.objectContaining({ accountId, instanceId: 'i-abc', action: 'instance_imported' }));
    expect(audit.mock.calls[0]![2].targetId).toBe(saveTarget.mock.calls[0]![1]);
  });

  it('lists firewall rules and idempotently ensures ports', async () => {
    const list = await request(`/cloud-accounts/${accountId}/instances/i-abc/firewall?region=cn-north-1`);
    expect(list.status).toBe(200);
    expect((await list.json()).rules).toEqual([{ ruleId: 'fw-1', protocol: 'TCP', portRange: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' }]);
    const ensure = await request(`/cloud-accounts/${accountId}/instances/i-abc/firewall/ensure?region=cn-north-1`, 'POST', { ports: [{ protocol: 'TCP', port: '443', remark: 'https' }] }, 'editor');
    expect(ensure.status).toBe(201);
    expect(await ensure.json()).toEqual({ created: [{ ruleId: 'fw-2', protocol: 'TCP', portRange: '443/443', sourceAddress: '0.0.0.0/0', remark: 'https' }], alreadyPresent: [] });
    expect(audit).toHaveBeenCalledWith(projectId, actorId, { accountId, instanceId: 'i-abc', action: 'firewall_ensured' });
  });

  it('rejects a missing encryption key and deletes accounts without fail', async () => {
    vi.stubEnv('FORGEKIT_DEPLOY_ENCRYPTION_KEY', '');
    expect((await request('/cloud-accounts', 'POST', { provider: 'jdcloud-lavm', name: 'x', defaultRegion: 'cn-north-1', credentials }, 'editor')).status).toBe(503);
    vi.stubEnv('FORGEKIT_DEPLOY_ENCRYPTION_KEY', key.toString('hex'));
    expect((await request(`/cloud-accounts/${accountId}`, 'DELETE', undefined, 'editor')).status).toBe(204);
    expect(removeAccount).toHaveBeenCalledWith(projectId, accountId, actorId);
  });
});
