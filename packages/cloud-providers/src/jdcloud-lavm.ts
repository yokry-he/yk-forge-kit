import { randomUUID } from 'node:crypto';
import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata, EnsureFirewallPort,
  EnsureFirewallPortsResponse,
} from '@forgekit/contracts';
import { cloudFailure } from './cloud-error-classify.js';
import { object, requestJson, type JsonObject } from './cloud-http.js';
import { CloudProviderError } from './errors.js';
import { buildCanonicalQueryString, signJdcloudV2 } from './jdcloud-signer.js';
import type { CloudProviderAdapter, CloudProviderOptions } from './types.js';
import { ensurePorts } from './firewall.js';

const SERVICE = 'lavm';
const HOST = 'lavm.jdcloud-api.com';
const ENDPOINT = `https://${HOST}`;
const ACCESS_KEY_FIELD = 'accessKeyId';
const SECRET_KEY_FIELD = 'secretAccessKey';

const PROVIDER = 'jdcloud-lavm';
const REGIONS = [
  { id: 'cn-north-1', name: '华北-北京' },
  { id: 'cn-east-1', name: '华东-宿迁' },
  { id: 'cn-east-2', name: '华东-上海' },
  { id: 'cn-south-1', name: '华南-广州' },
  { id: 'cn-hongkong-1', name: '中国香港' },
];

export type { CloudFetch } from './types.js';
export type JdcloudLavmOptions = CloudProviderOptions;

export class JdcloudLavmAdapter implements CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata = {
    id: PROVIDER,
    name: '京东云轻量云主机',
    description: '发现并导入京东云轻量云主机（LAVM）实例，读取并放行防火墙端口。',
    supportsInstanceDiscovery: true,
    supportsFirewallManagement: true,
    regions: REGIONS,
    credentialFields: [
      { key: ACCESS_KEY_FIELD, label: 'Access Key', secret: false, required: true, placeholder: '京东云 Access Key ID' },
      { key: SECRET_KEY_FIELD, label: 'Secret Key', secret: true, required: true, placeholder: '京东云 Secret Access Key' },
    ],
  };

  constructor(private readonly options: JdcloudLavmOptions = {}) {}

  private async request(action: string, method: 'GET' | 'POST', region: string, path: string,
    query: Record<string, string | undefined>, credentials: CloudCredentialValues, body?: unknown) {
    const context = { provider: PROVIDER, credentials, action } as const;
    const accessKeyId = credentials[ACCESS_KEY_FIELD], secretAccessKey = credentials[SECRET_KEY_FIELD];
    if (!accessKeyId || !secretAccessKey) throw cloudFailure(context, null, 'MissingCredentials');
    const payload = body === undefined ? '' : JSON.stringify(body);
    const signed = signJdcloudV2({ accessKeyId, secretAccessKey }, {
      method, path, query, body: payload, regionId: region, serviceName: SERVICE, host: HOST,
      date: this.options.now?.() ?? new Date(), nonce: this.options.nonce?.() ?? randomUUID(),
    });
    const queryString = buildCanonicalQueryString(query);
    const url = `${ENDPOINT}${path}${queryString ? `?${queryString}` : ''}`;
    const { ok, status, json } = await requestJson(context, this.options, url, {
      method, headers: { ...signed.headers, authorization: signed.authorization }, body: payload || undefined,
    });
    if (!ok || json?.error != null) {
      // 京东云可把数字错误状态放在 code 或 status，另一字段保留厂商错误码。
      const error = object(json?.error);
      const fields = [error?.status, error?.code];
      const nestedStatus = fields.find(value => (typeof value === 'number' || typeof value === 'string') && /^[45]\d\d$/.test(String(value)));
      const code = [error?.code, error?.status].find(value => typeof value === 'string' && !/^\d+$/.test(value));
      throw cloudFailure(context, status, code, error?.message, nestedStatus ? Number(nestedStatus) : status);
    }
    return object(json?.result) ?? {};
  }

  async validateCredentials(credentials: CloudCredentialValues, region?: string): Promise<void> {
    await this.listInstances(credentials, region ?? this.metadata.regions[0]?.id ?? '', 1);
  }

  async listInstances(credentials: CloudCredentialValues, region: string, pageSize = 100): Promise<CloudInstance[]> {
    const body = await this.request('describeInstances', 'GET', region, `/v1/regions/${region}/instances`,
      { pageNumber: '1', pageSize: String(pageSize) }, credentials);
    const instances = body.instances;
    if (!Array.isArray(instances)) return [];
    return instances.map((raw) => mapInstance(raw)).filter((instance): instance is CloudInstance => invariant(instance.instanceId));
  }

  async getInstanceDetail(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudInstance> {
    const action = 'describeInstance';
    const body = await this.request(action, 'GET', region, `/v1/regions/${region}/instances/${encodeURIComponent(instanceId)}`, {}, credentials);
    const raw = object(body.instance);
    if (!raw) throw cloudFailure({ provider: PROVIDER, credentials, action }, null, 'ResourceNotFound');
    return mapInstance(raw);
  }

  async listFirewallRules(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudFirewallRule[]> {
    const body = await this.request('describeFirewallRules', 'GET', region, `/v1/regions/${region}/firewallRule`,
      { instanceId, pageNumber: '1', pageSize: '100' }, credentials);
    const rules = body.firewallRules;
    if (!Array.isArray(rules)) return [];
    return rules.map((raw) => mapRule(raw)).filter((rule): rule is CloudFirewallRule => invariant(rule.ruleId) && rule.protocol !== null);
  }

  async ensureFirewallPorts(credentials: CloudCredentialValues, region: string, instanceId: string,
    ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse> {
    const existing = await this.listFirewallRules(credentials, region, instanceId);
    return ensurePorts(existing, ports, (port, source) => this.createFirewallRule(
      credentials, region, instanceId, port.protocol, `${port.port}/${port.port}`, source, port.remark,
    ));
  }

  private async createFirewallRule(credentials: CloudCredentialValues, region: string, instanceId: string,
    protocol: 'TCP' | 'UDP', port: string, sourceAddress: string, remark?: string): Promise<CloudFirewallRule> {
    const body = await this.request('createFirewallRule', 'POST', region, `/v1/regions/${region}/firewallRule`, {}, credentials, {
      instanceId, sourceAddress, ruleProtocol: protocol, port, ...(remark ? { remark } : {}),
    });
    const ruleId = body.firewallId;
    if (typeof ruleId !== 'string' || !ruleId) throw new CloudProviderError('provider_error', '京东云未能返回新建防火墙规则 ID。');
    return { ruleId, protocol, portRange: port, sourceAddress, remark: remark ?? null };
  }
}

function mapInstance(raw: unknown): CloudInstance {
  const value = (raw && typeof raw === 'object' ? raw : {}) as JsonObject;
  return {
    instanceId: stringOrNull(value.instanceId) ?? '',
    name: stringOrNull(value.instanceName) ?? '',
    region: stringOrNull(value.regionId) ?? '',
    status: stringOrNull(value.status) ?? '',
    publicIp: stringOrNull(value.publicIpAddress),
    privateIp: stringOrNull(value.innerIpAddress),
    // CPU/memory/disk/OS live on the joined Plan/Image models and are left null in the LAVM list shape.
    osName: null, cpu: null, memoryGb: null, diskGb: null,
    createdAt: isoTimestamp(value.createdTime),
  };
}

function mapRule(raw: unknown): { ruleId: string; protocol: 'TCP' | 'UDP' | null; portRange: string; sourceAddress: string | null; remark: string | null } {
  const value = (raw && typeof raw === 'object' ? raw : {}) as JsonObject;
  const protocol = stringOrNull(value.ruleProtocol)?.toUpperCase();
  return {
    ruleId: stringOrNull(value.ruleId) ?? '',
    protocol: protocol === 'TCP' || protocol === 'UDP' ? protocol : null,
    portRange: stringOrNull(value.port) ?? '',
    sourceAddress: stringOrNull(value.sourceAddress),
    remark: stringOrNull(value.remark),
  };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

function invariant(value: string): boolean {
  return value.length > 0;
}