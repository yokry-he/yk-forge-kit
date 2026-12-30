import { randomUUID } from 'node:crypto';
import {
  BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable,
  NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import {
  CloudAccountSchema, CloudCredentialValuesSchema, CloudFirewallListSchema, CloudInstanceListSchema,
  CloudProviderCatalogSchema, CloudValidateResponseSchema, EnsureFirewallPortsResponseSchema,
  type CloudAccount, type CloudAccountCreate, type CloudCredentialValues, type CloudImportTarget,
  type CloudProviderMetadata, type CloudValidateResponse, type EnsureFirewallPort,
} from '@forgekit/contracts';
import {
  CloudAccountRepository, CloudAccountNotFoundError, CloudAccountLimitError, DeployRepository, DeployConflictError,
  decryptCloudAccount, deployEncryptionKey, encryptCloudAccount, encryptDeployKey, requireUnencryptedPrivateKey,
  type CloudAccountRow,
} from '@forgekit/db';
import {
  CloudAuthError, CloudNetworkError, CloudNotFoundError, CloudProviderError, CloudProviderRegistry,
  CloudRateLimitError, CloudUnsupportedError, type CloudErrorDetail,
} from '@forgekit/cloud-providers';
import { DatabaseService } from './database.service';
import { ProjectsService } from './projects.service';
import { InvitationRateLimiter } from './invitation-rate-limiter';
import { serializeTarget } from './deploys.service';
import { authorizeDeployment } from './project-authorization';
import type { ProjectAuthContext } from './project-auth-context';

@Injectable()
export class CloudService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(InvitationRateLimiter) private readonly limiter: InvitationRateLimiter,
    @Inject(CloudProviderRegistry) private readonly registry: CloudProviderRegistry,
  ) {}

  private get accounts() { return new CloudAccountRepository(this.database.db); }
  private get deploys() { return new DeployRepository(this.database.db); }

  private async authorize(projectId: string, auth: ProjectAuthContext, write: boolean) {
    return authorizeDeployment(this.projects, this.limiter, projectId, auth, write ? 'deploy:manage' : 'deploy:read',
      write ? 'cloud-write' : undefined);
  }

  private encryptionKey() {
    try { return deployEncryptionKey(process.env.FORGEKIT_DEPLOY_ENCRYPTION_KEY); }
    catch { throw new ServiceUnavailableException('云账号凭据加密尚未配置。'); }
  }

  private requireProvider(id: string): CloudProviderMetadata {
    try { return this.registry.get(id).metadata; }
    catch (error) { throw cloudHttpError(error); }
  }

  private async fetchAccount(projectId: string, accountId: string): Promise<CloudAccountRow> {
    const account = await this.accounts.get(projectId, accountId);
    if (!account) throw new NotFoundException('云账号不存在。');
    return account;
  }

  private async decryptCredentials(account: CloudAccountRow): Promise<CloudCredentialValues> {
    let key: Buffer | undefined;
    try {
      key = this.encryptionKey();
      const buffer = decryptCloudAccount(account.encryptedCredentials, key, account.projectId, account.id);
      try {
        return CloudCredentialValuesSchema.parse(JSON.parse(buffer.toString('utf8')));
      } catch { throw new ServiceUnavailableException('云账号凭据无法解密，请删除后重新添加。'); }
      finally { buffer.fill(0); }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('云账号凭据无法解密，请删除后重新添加。');
    } finally {
      key?.fill(0);
    }
  }

  private async serializeAccount(account: CloudAccountRow): Promise<CloudAccount> {
    const credentials = await this.decryptCredentials(account);
    return CloudAccountSchema.parse({
      id: account.id, projectId: account.projectId, provider: account.provider, name: account.name,
      defaultRegion: account.defaultRegion, maskedCredentials: this.registry.maskCredentials(account.provider, credentials),
      createdAt: account.createdAt.toISOString(), updatedAt: account.updatedAt.toISOString(),
    });
  }

  private requireRegion(metadata: CloudProviderMetadata, chosen: string): string {
    if (!metadata.supportsInstanceDiscovery || metadata.comingSoon) {
      throw new BadRequestException('该云厂商不支持添加云账号。');
    }
    if (!metadata.regions.some(item => item.id === chosen)) {
      throw new BadRequestException('请从该云厂商支持的地域中选择。');
    }
    return chosen;
  }

  private regionOf(account: CloudAccountRow, region?: string): string {
    return this.requireRegion(this.requireProvider(account.provider), region ?? account.defaultRegion);
  }

  async providers(projectId: string, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, false);
    return CloudProviderCatalogSchema.parse(this.registry.catalog());
  }

  async listAccounts(projectId: string, auth: ProjectAuthContext): Promise<CloudAccount[]> {
    await this.authorize(projectId, auth, false);
    const rows = await this.accounts.list(projectId);
    return Promise.all(rows.map((row) => this.serializeAccount(row)));
  }

  async createAccount(projectId: string, input: CloudAccountCreate, auth: ProjectAuthContext): Promise<CloudAccount> {
    const actor = await this.authorize(projectId, auth, true);
    const metadata = this.requireProvider(input.provider);
    this.requireRegion(metadata, input.defaultRegion);
    const { credentialFields } = metadata;
    // 仅保存目录声明的字段，避免误存切换厂商前的凭据。
    if (Object.keys(input.credentials).some(key => !credentialFields.some(field => field.key === key))) {
      throw new BadRequestException('凭据字段与所选云厂商不匹配。');
    }
    for (const field of credentialFields) {
      if (field.required && !input.credentials[field.key]?.trim()) throw new BadRequestException(`缺少必填凭据字段：${field.key}。`);
    }
    let key: Buffer | undefined;
    try {
      key = this.encryptionKey();
      const id = randomUUID();
      const encrypted = encryptCloudAccount(JSON.stringify(input.credentials), key, projectId, id);
      const row = await this.accounts.create(projectId, id, actor, {
        provider: input.provider, name: input.name, defaultRegion: input.defaultRegion, encryptedCredentials: encrypted,
      });
      return await this.serializeAccount(row);
    } catch (error) {
      if (error instanceof CloudAccountLimitError) throw new ConflictException('每项目最多 100 个云账号。');
      throw cloudHttpError(error);
    } finally {
      key?.fill(0);
    }
  }

  async removeAccount(projectId: string, accountId: string, auth: ProjectAuthContext): Promise<void> {
    const actor = await this.authorize(projectId, auth, true);
    try { await this.accounts.remove(projectId, accountId, actor); }
    catch (error) {
      if (error instanceof CloudAccountNotFoundError) throw new NotFoundException('云账号不存在。');
      throw error;
    }
  }

  async validateAccount(projectId: string, accountId: string, region: string | undefined, auth: ProjectAuthContext): Promise<CloudValidateResponse> {
    const actor = await this.authorize(projectId, auth, true);
    const account = await this.fetchAccount(projectId, accountId);
    const chosen = this.regionOf(account, region);
    const credentials = await this.decryptCredentials(account);
    try {
      await this.registry.get(account.provider).validateCredentials(credentials, chosen);
    } catch (error) { throw cloudHttpError(error); }
    await this.accounts.audit(projectId, actor, { accountId, action: 'validated' });
    return CloudValidateResponseSchema.parse({ ok: true, provider: account.provider, region: chosen });
  }

  async listInstances(projectId: string, accountId: string, region: string | undefined, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, false);
    const account = await this.fetchAccount(projectId, accountId);
    const chosen = this.regionOf(account, region);
    const credentials = await this.decryptCredentials(account);
    try {
      const instances = await this.registry.get(account.provider).listInstances(credentials, chosen);
      return CloudInstanceListSchema.parse({ instances });
    } catch (error) { throw cloudHttpError(error); }
  }

  async importTarget(projectId: string, accountId: string, instanceId: string, region: string | undefined,
    input: CloudImportTarget, auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, true);
    const account = await this.fetchAccount(projectId, accountId);
    const chosen = this.regionOf(account, region);
    const credentials = await this.decryptCredentials(account);
    let instance;
    try { instance = await this.registry.get(account.provider).getInstanceDetail(credentials, chosen, instanceId); }
    catch (error) { throw cloudHttpError(error); }
    const host = input.host ?? instance.publicIp;
    if (!host) throw new BadRequestException('该实例没有公网 IP，无法导入为部署目标。');

    let key: Buffer | undefined;
    try {
      key = this.encryptionKey();
      try { requireUnencryptedPrivateKey(input.privateKey); }
      catch { throw new BadRequestException('请使用有效的专用无口令 SSH 私钥。'); }
      const targetId = randomUUID();
      const encrypted = encryptDeployKey(input.privateKey.endsWith('\n') ? input.privateKey : input.privateKey + '\n', key, projectId, targetId);
      try {
        await this.deploys.saveTarget(projectId, targetId, actor, {
          name: input.name, host, port: input.port, username: input.username, hostKey: input.hostKey,
          basePath: input.basePath, retention: input.retention,
        }, encrypted, true, { cloudProvider: account.provider, cloudAccountId: account.id, cloudRegion: chosen, cloudInstanceId: instanceId });
      } catch (error) { throw cloudHttpError(error); }
      const target = await this.deploys.target(projectId, targetId);
      await this.accounts.audit(projectId, actor, { accountId, targetId, instanceId, action: 'instance_imported' });
      return serializeTarget(target!);
    } finally {
      key?.fill(0);
    }
  }

  async listFirewall(projectId: string, accountId: string, instanceId: string, region: string | undefined, auth: ProjectAuthContext) {
    await this.authorize(projectId, auth, false);
    const account = await this.fetchAccount(projectId, accountId);
    const chosen = this.regionOf(account, region);
    const credentials = await this.decryptCredentials(account);
    try {
      const rules = await this.registry.get(account.provider).listFirewallRules(credentials, chosen, instanceId);
      return CloudFirewallListSchema.parse({ rules });
    } catch (error) { throw cloudHttpError(error); }
  }

  async ensureFirewall(projectId: string, accountId: string, instanceId: string, region: string | undefined,
    ports: EnsureFirewallPort[], auth: ProjectAuthContext) {
    const actor = await this.authorize(projectId, auth, true);
    const account = await this.fetchAccount(projectId, accountId);
    const chosen = this.regionOf(account, region);
    const credentials = await this.decryptCredentials(account);
    try {
      const result = await this.registry.get(account.provider).ensureFirewallPorts(credentials, chosen, instanceId, ports);
      await this.accounts.audit(projectId, actor, { accountId, instanceId, action: 'firewall_ensured' });
      return EnsureFirewallPortsResponseSchema.parse(result);
    } catch (error) { throw cloudHttpError(error); }
  }
}

// 云厂商的认证错误不能变成控制台登录失效（401）。只透传适配器已脱敏的四个字段。
function providerException({ reason, provider, action, providerCode }: CloudErrorDetail) {
  const [name, control] = {
    'jdcloud-lavm': ['京东云', 'IAM'],
    'tencent-lighthouse': ['腾讯云', 'CAM'],
    'aliyun-swas': ['阿里云', 'RAM'],
  }[provider];
  const response = (statusCode: number, message: string) => new HttpException({
    statusCode, message, cloudError: { reason, provider, action, providerCode },
  }, statusCode);
  const operation = `${name} ${action}`;
  switch (reason) {
    case 'missing_permission':
      return response(403, `${name}拒绝了操作 ${action}，当前密钥缺少该权限。请在${name}访问控制（${control}）中为调用身份授予包含 ${action} 的策略后重试。`);
    case 'invalid_credentials':
      return response(400, `${operation} 未能验证凭据。请核对密钥 ID、所属账号和令牌，重新添加并校验。`);
    case 'signature_mismatch':
      return response(400, `${operation} 的请求签名不匹配。请确认密钥 ID 和密钥成对且无多余空格，重新添加并校验。`);
    case 'clock_skew':
      return response(400, `${operation} 的请求时间偏差过大或已过期。请同步运行 API 的主机时钟后重试。`);
    case 'key_expired_or_disabled':
      return response(400, `${operation} 使用的密钥或令牌已过期或被停用。请更换有效凭据后重新校验。`);
    case 'rate_limited':
      return response(429, `${operation} 请求过于频繁。请降低请求频率，稍后重试。`);
    case 'region_or_service_not_enabled':
      return response(400, `${operation} 在所选地域不可用。请核对实例地域，并确认该账号已开通对应服务。`);
    case 'not_found':
      return response(404, `${operation} 找不到云资源。请核对账号和地域，刷新实例列表后重试。`);
    case 'network_unavailable':
      return response(503, `${operation} 连接失败。请检查 API 主机的网络、DNS 和出站访问后重试。`);
    case 'provider_error':
      if (providerCode === 'FirewallRuleLimitExceed') return response(409, `${operation} 的防火墙规则数已达上限。请检查现有规则和配额后重试。`);
      return response(502, `${operation} 返回异常。请稍后重试，若持续失败请联系云厂商并提供错误码 ${providerCode}。`);
  }
}

function cloudHttpError(error: unknown) {
  if (error instanceof CloudProviderError && error.detail) return providerException(error.detail);
  if (error instanceof CloudAuthError) return new BadRequestException('云平台认证失败，请核对账号与密钥配置。');
  if (error instanceof CloudNotFoundError) return new NotFoundException('云资源不存在或已被删除。');
  if (error instanceof CloudRateLimitError) return new HttpException('云平台请求频率受限，请稍后重试。', HttpStatus.TOO_MANY_REQUESTS);
  if (error instanceof CloudNetworkError) return new ServiceUnavailableException('无法连接云平台，请检查网络后重试。');
  if (error instanceof CloudUnsupportedError) return new BadRequestException(error.message);
  if (error instanceof DeployConflictError) return new ConflictException('部署目标创建冲突，请重试。');
  if (error instanceof CloudProviderError) return new ServiceUnavailableException('云平台响应异常，请稍后重试。');
  return error;
}