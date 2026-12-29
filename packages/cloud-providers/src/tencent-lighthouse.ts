import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata, EnsureFirewallPort,
  EnsureFirewallPortsResponse,
} from '@forgekit/contracts';
import { collectPages, invalidResponse, object, PAGE_SIZE, postJson, rows, safeCode, size, str, timestamp, type JsonObject } from './cloud-http.js';
import { CloudAuthError, CloudNotFoundError, CloudProviderError, CloudRateLimitError } from './errors.js';
import { DuplicateFirewallRule, ensurePorts, protocols } from './firewall.js';
import { signTencentV3 } from './tencent-signer.js';
import type { CloudProviderAdapter, CloudProviderOptions } from './types.js';

const HOST = 'lighthouse.tencentcloudapi.com';
const REGIONS = [
  { id: 'ap-guangzhou', name: '华南地区（广州）' },
  { id: 'ap-shanghai', name: '华东地区（上海）' },
  { id: 'ap-beijing', name: '华北地区（北京）' },
  { id: 'ap-chengdu', name: '西南地区（成都）' },
  { id: 'ap-nanjing', name: '华东地区（南京）' },
  { id: 'ap-chongqing', name: '西南地区（重庆）' },
  { id: 'ap-hongkong', name: '港澳台地区（中国香港）' },
  { id: 'ap-singapore', name: '亚太东南（新加坡）' },
  { id: 'ap-tokyo', name: '亚太东北（东京）' },
  { id: 'ap-seoul', name: '亚太东北（首尔）' },
  { id: 'ap-bangkok', name: '亚太东南（曼谷）' },
  { id: 'ap-jakarta', name: '亚太东南（雅加达）' },
  { id: 'eu-frankfurt', name: '欧洲地区（法兰克福）' },
  { id: 'na-siliconvalley', name: '美国西部（硅谷）' },
  { id: 'na-ashburn', name: '美国东部（弗吉尼亚）' },
  { id: 'sa-saopaulo', name: '南美地区（圣保罗）' },
];

function httpError(status: number, code: string, credentials: CloudCredentialValues = {}): CloudProviderError {
  // InvalidRegion 在腾讯云也可能带 AuthFailure 前缀，需先于通用鉴权分支识别。
  if (['UnsupportedRegion', 'AuthFailure.InvalidRegion', 'InvalidParameterValue.Region', 'InvalidParameter.Region'].includes(code)) {
    return new CloudProviderError('provider_error', '腾讯云地域无效或该地域未开通轻量应用服务器。');
  }
  if (status === 401 || status === 403 || /^(AuthFailure|SignatureFailure|UnauthorizedOperation)/.test(code)) {
    return new CloudAuthError('腾讯云凭据无效或无权限。');
  }
  if (status === 429 || code.startsWith('RequestLimitExceeded')) return new CloudRateLimitError();
  if (status === 404 || code.startsWith('ResourceNotFound')) return new CloudNotFoundError();
  if (status >= 500) return new CloudProviderError('provider_error', '腾讯云平台暂时不可用，请稍后重试。');
  if (code === 'InvalidParameter.FirewallRulesDuplicated') return new DuplicateFirewallRule();
  return new CloudProviderError('provider_error', `腾讯云返回错误（${safeCode(code, status, credentials)}）。`);
}

export class TencentLighthouseAdapter implements CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata = {
    id: 'tencent-lighthouse',
    name: '腾讯云轻量应用服务器',
    description: '发现并导入腾讯云 Lighthouse 实例，查看防火墙并按来源放行端口。',
    supportsInstanceDiscovery: true,
    supportsFirewallManagement: true,
    regions: REGIONS,
    credentialFields: [
      { key: 'secretId', label: 'SecretId', secret: false, required: true, placeholder: '腾讯云 SecretId' },
      { key: 'secretKey', label: 'SecretKey', secret: true, required: true, placeholder: '腾讯云 SecretKey' },
    ],
  };

  constructor(private readonly options: CloudProviderOptions = {}) {}

  private async request(credentials: CloudCredentialValues, region: string, action: string, params: JsonObject) {
    const { secretId, secretKey } = credentials;
    if (!secretId || !secretKey) throw new CloudAuthError('缺少腾讯云 SecretId / SecretKey。');
    if (!REGIONS.some(item => item.id === region)) throw httpError(400, 'UnsupportedRegion');
    const payload = JSON.stringify(params);
    const signed = signTencentV3({ secretId, secretKey }, {
      service: 'lighthouse', host: HOST, action, version: '2020-03-24', region,
      timestamp: Math.floor((this.options.now?.().getTime() ?? Date.now()) / 1000), payload,
    });
    const { ok, status, json } = await postJson(this.options, `https://${HOST}/`,
      { ...signed.headers, authorization: signed.authorization }, payload);
    const response = object(json?.Response);
    if (!ok || response?.Error != null) {
      throw httpError(status, str(object(response?.Error)?.Code) ?? '', credentials);
    }
    if (!response) throw invalidResponse();
    return response;
  }

  async validateCredentials(credentials: CloudCredentialValues, region = REGIONS[0]!.id): Promise<void> {
    rows(await this.request(credentials, region, 'DescribeInstances', { Offset: 0, Limit: 1 }), 'InstanceSet');
  }

  async listInstances(credentials: CloudCredentialValues, region: string): Promise<CloudInstance[]> {
    const data = await collectPages('InstanceSet', Offset =>
      this.request(credentials, region, 'DescribeInstances', { Offset, Limit: PAGE_SIZE }));
    return data.map(item => mapInstance(item, region));
  }

  async getInstanceDetail(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudInstance> {
    const data = await this.request(credentials, region, 'DescribeInstances', { InstanceIds: [instanceId] });
    const instance = rows(data, 'InstanceSet').find(item => item.InstanceId === instanceId);
    if (!instance) throw new CloudNotFoundError();
    return mapInstance(instance, region);
  }

  async listFirewallRules(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudFirewallRule[]> {
    const data = await collectPages('FirewallRuleSet', Offset =>
      this.request(credentials, region, 'DescribeFirewallRules', { InstanceId: instanceId, Offset, Limit: PAGE_SIZE }));
    return data.flatMap(item => {
      const port = str(item.Port);
      if (!port || str(item.Action)?.toUpperCase() !== 'ACCEPT') return [];
      const source = str(item.CidrBlock);
      return protocols(item.Protocol).map(protocol => ({
        ruleId: ruleId(protocol, port, source), protocol, portRange: port, sourceAddress: source,
        remark: str(item.FirewallRuleDescription),
      }));
    });
  }

  async ensureFirewallPorts(credentials: CloudCredentialValues, region: string, instanceId: string,
    ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse> {
    const existing = await this.listFirewallRules(credentials, region, instanceId);
    return ensurePorts(existing, ports, async ({ protocol, port, remark }, source) => {
      await this.request(credentials, region, 'CreateFirewallRules', {
        InstanceId: instanceId,
        FirewallRules: [{ Protocol: protocol, Port: port, CidrBlock: source, Action: 'ACCEPT',
          ...(remark ? { FirewallRuleDescription: remark } : {}) }],
      });
      return { ruleId: ruleId(protocol, port, source), protocol, portRange: port, sourceAddress: source, remark: remark ?? null };
    });
  }
}

// Lighthouse 没有规则 ID，用规则内容标识，分页或排序变化时仍保持稳定。
function ruleId(protocol: string, port: string, source: string | null) {
  return `tc-${protocol}-${port}-${source ?? ''}`;
}

const STATUS = new Map([
  ['pending', 'creating'], ['launch_failed', 'failed'], ['shutdown', 'deleting'],
  ['terminating', 'deleting'], ['freezing', 'suspended'],
]);

function mapInstance(item: JsonObject, region: string): CloudInstance {
  const instanceId = str(item.InstanceId);
  if (!instanceId) throw invalidResponse();
  const state = str(item.InstanceState)?.toLowerCase() ?? 'unknown';
  const status = STATUS.get(state) ?? state;
  return {
    instanceId, name: str(item.InstanceName) ?? instanceId, region, status,
    publicIp: Array.isArray(item.PublicAddresses) ? str(item.PublicAddresses[0]) : null,
    privateIp: Array.isArray(item.PrivateAddresses) ? str(item.PrivateAddresses[0]) : null,
    cpu: size(item.CPU), memoryGb: size(item.Memory), diskGb: size(object(item.SystemDisk)?.DiskSize),
    osName: str(item.OsName), createdAt: timestamp(item.CreatedTime),
  };
}
