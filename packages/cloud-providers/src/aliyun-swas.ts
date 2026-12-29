import { randomUUID } from 'node:crypto';
import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata, EnsureFirewallPort,
  EnsureFirewallPortsResponse,
} from '@forgekit/contracts';
import { signAliyunV3 } from './aliyun-signer.js';
import { collectPages, invalidResponse, object, PAGE_SIZE, postJson, rows, safeCode, size, str, timestamp, type JsonObject } from './cloud-http.js';
import { CloudAuthError, CloudNotFoundError, CloudProviderError, CloudRateLimitError, CloudUnsupportedError } from './errors.js';
import { DEFAULT_SOURCE, DuplicateFirewallRule, ensurePorts, protocols } from './firewall.js';
import type { CloudProviderAdapter, CloudProviderOptions } from './types.js';

const REGIONS = [
  { id: 'cn-hangzhou', name: '华东1（杭州）' },
  { id: 'cn-shanghai', name: '华东2（上海）' },
  { id: 'cn-beijing', name: '华北2（北京）' },
  { id: 'cn-shenzhen', name: '华南1（深圳）' },
  { id: 'cn-qingdao', name: '华北1（青岛）' },
  { id: 'cn-zhangjiakou', name: '华北3（张家口）' },
  { id: 'cn-huhehaote', name: '华北5（呼和浩特）' },
  { id: 'cn-chengdu', name: '西南1（成都）' },
  { id: 'cn-guangzhou', name: '华南3（广州）' },
  { id: 'cn-hongkong', name: '中国香港' },
  { id: 'ap-southeast-1', name: '新加坡' },
  { id: 'ap-northeast-1', name: '日本（东京）' },
  { id: 'us-west-1', name: '美国（硅谷）' },
  { id: 'eu-central-1', name: '德国（法兰克福）' },
];

function httpError(status: number, code: string, credentials: CloudCredentialValues = {}): CloudProviderError {
  if (code === 'RegionIdNotMatchHost' || code.startsWith('InvalidRegion')) {
    return new CloudProviderError('provider_error', '阿里云地域无效或与接入地址不匹配。');
  }
  if (status === 401 || /^(InvalidAccessKeyId|Forbidden|InvalidSecurityToken)/.test(code)
    || ['SignatureDoesNotMatch', 'IncompleteSignature', 'NoPermission'].includes(code)) {
    return new CloudAuthError('阿里云凭据无效或无权限。');
  }
  if (status === 429 || code.startsWith('Throttling')) return new CloudRateLimitError();
  if (status === 404 || code === 'InvalidInstanceId.NotFound') return new CloudNotFoundError();
  if (status >= 500) return new CloudProviderError('provider_error', '阿里云平台暂时不可用，请稍后重试。');
  if (code === 'FirewallRuleAlreadyExist') return new DuplicateFirewallRule();
  if (code === 'FirewallRuleLimitExceed') return new CloudProviderError('provider_error', '该实例的防火墙规则数量已达上限。');
  return new CloudProviderError('provider_error', `阿里云返回错误（${safeCode(code, status, credentials)}）。`);
}

export class AliyunSwasAdapter implements CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata = {
    id: 'aliyun-swas',
    name: '阿里云轻量应用服务器',
    description: '发现并导入阿里云 SWAS 实例，查看防火墙并向所有 IPv4 地址放行端口。',
    supportsInstanceDiscovery: true,
    supportsFirewallManagement: true,
    regions: REGIONS,
    credentialFields: [
      { key: 'accessKeyId', label: 'AccessKey ID', secret: false, required: true, placeholder: '阿里云 AccessKey ID' },
      { key: 'accessKeySecret', label: 'AccessKey Secret', secret: true, required: true, placeholder: '阿里云 AccessKey Secret' },
    ],
  };

  constructor(private readonly options: CloudProviderOptions = {}) {}

  private async request(credentials: CloudCredentialValues, region: string, action: string, params: Record<string, string>) {
    const { accessKeyId, accessKeySecret } = credentials;
    if (!accessKeyId || !accessKeySecret) throw new CloudAuthError('缺少阿里云 AccessKey ID / AccessKey Secret。');
    // 地域直接参与域名拼接，适配器独立使用时也必须限制在目录内。
    if (!REGIONS.some(item => item.id === region)) throw httpError(400, 'InvalidRegionId');
    const host = `swas.${region}.aliyuncs.com`;
    const signed = signAliyunV3({ accessKeyId, accessKeySecret }, {
      host, action, version: '2020-06-01', date: this.options.now?.() ?? new Date(),
      nonce: this.options.nonce?.() ?? randomUUID(), query: { RegionId: region, ...params },
    });
    const { ok, status, json } = await postJson(this.options, `https://${host}/?${signed.query}`,
      { ...signed.headers, authorization: signed.authorization });
    if (!ok || json?.Code) throw httpError(status, str(json?.Code) ?? '', credentials);
    if (!json) throw invalidResponse();
    return json;
  }

  async validateCredentials(credentials: CloudCredentialValues, region = REGIONS[0]!.id): Promise<void> {
    rows(await this.request(credentials, region, 'ListInstances', { PageNumber: '1', PageSize: '1' }), 'Instances');
  }

  async listInstances(credentials: CloudCredentialValues, region: string): Promise<CloudInstance[]> {
    const data = await collectPages('Instances', (_, page) =>
      this.request(credentials, region, 'ListInstances', { PageNumber: String(page), PageSize: String(PAGE_SIZE) }));
    return data.map(item => mapInstance(item, region));
  }

  async getInstanceDetail(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudInstance> {
    const data = await this.request(credentials, region, 'ListInstances', {
      PageNumber: '1', PageSize: '1', InstanceIds: JSON.stringify([instanceId]),
    });
    const instance = rows(data, 'Instances').find(item => item.InstanceId === instanceId);
    if (!instance) throw new CloudNotFoundError();
    return mapInstance(instance, region);
  }

  async listFirewallRules(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudFirewallRule[]> {
    const data = await collectPages('FirewallRules', (_, page) => this.request(credentials, region, 'ListFirewallRules', {
      InstanceId: instanceId, PageNumber: String(page), PageSize: String(PAGE_SIZE),
    }));
    return data.flatMap(item => {
      const port = str(item.Port), id = str(item.RuleId);
      if (!port || !id || str(item.Policy)?.toLowerCase() !== 'accept') return [];
      return protocols(item.RuleProtocol).map(protocol => ({
        ruleId: id, protocol, portRange: port,
        sourceAddress: str(item.SourceCidrIp), remark: str(item.Remark),
      }));
    });
  }

  async ensureFirewallPorts(credentials: CloudCredentialValues, region: string, instanceId: string,
    ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse> {
    // CreateFirewallRule 无来源参数，必须在首个写操作前拒绝整个不兼容的批次。
    if (ports.some(port => port.sourceAddress !== undefined && port.sourceAddress !== DEFAULT_SOURCE)) {
      throw new CloudUnsupportedError('阿里云轻量应用服务器仅支持向 0.0.0.0/0 放行端口，无法指定其他来源地址。');
    }
    const existing = await this.listFirewallRules(credentials, region, instanceId);
    return ensurePorts(existing, ports, async ({ protocol, port, remark }, source) => {
      const portRange = `${port}/${port}`;
      const data = await this.request(credentials, region, 'CreateFirewallRule', {
        InstanceId: instanceId, RuleProtocol: protocol, Port: portRange, ClientToken: randomUUID(),
        ...(remark ? { Remark: remark } : {}),
      });
      const ruleId = str(data.FirewallId);
      if (!ruleId) throw new CloudProviderError('provider_error', '阿里云未能返回新建防火墙规则 ID。');
      return { ruleId, protocol, portRange, sourceAddress: source, remark: remark ?? null };
    });
  }
}

function mapInstance(item: JsonObject, region: string): CloudInstance {
  const instanceId = str(item.InstanceId);
  if (!instanceId) throw invalidResponse();
  const state = str(item.Status)?.toLowerCase() ?? 'unknown';
  const status = state === 'resetting' || state === 'upgrading' ? 'rebuilding' : state === 'disabled' ? 'suspended' : state;
  const spec = object(item.ResourceSpec), image = object(item.Image);
  return {
    instanceId, name: str(item.InstanceName) ?? instanceId, region: str(item.RegionId) ?? region, status,
    publicIp: str(item.PublicIpAddress), privateIp: str(item.InnerIpAddress), createdAt: timestamp(item.CreationTime),
    osName: str(image?.ImageName) ?? str(image?.OsType), cpu: size(spec?.Cpu), memoryGb: size(spec?.Memory), diskGb: size(spec?.DiskSize),
  };
}
