import { randomUUID } from 'node:crypto';
import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata, EnsureFirewallPort,
  EnsureFirewallPortsResponse,
} from '@forgekit/contracts';
import { CloudAuthError, CloudNetworkError, CloudNotFoundError, CloudProviderError, CloudRateLimitError } from './errors.js';
import { buildCanonicalQueryString, signJdcloudV2 } from './jdcloud-signer.js';
import type { CloudProviderAdapter } from './types.js';

const SERVICE = 'lavm';
const HOST = 'lavm.jdcloud-api.com';
const ENDPOINT = `https://${HOST}`;
const DEFAULT_SOURCE_CIDR = '0.0.0.0/0';
const ACCESS_KEY_FIELD = 'accessKeyId';
const SECRET_KEY_FIELD = 'secretAccessKey';

const REGIONS = [
  { id: 'cn-north-1', name: '华北-北京' },
  { id: 'cn-east-1', name: '华东-宿迁' },
  { id: 'cn-east-2', name: '华东-上海' },
  { id: 'cn-south-1', name: '华南-广州' },
  { id: 'cn-hongkong-1', name: '中国香港' },
];

interface FetchResponse { ok: boolean; status: number; text(): Promise<string>; }
export type CloudFetch = (url: string, init: {
  method: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal;
}) => Promise<FetchResponse>;

const defaultFetch: CloudFetch = (url, init) => fetch(url, init);

export interface JdcloudLavmOptions {
  fetch?: CloudFetch;
  now?: () => Date;
  nonce?: () => string;
  timeoutMs?: number;
}

type JsonObject = Record<string, unknown>;

export class JdcloudLavmAdapter implements CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata = {
    id: 'jdcloud-lavm',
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

  private readonly fetchFn: CloudFetch;
  private readonly nowFn: () => Date;
  private readonly nonceFn: () => string;
  private readonly timeoutMs: number;

  constructor(options: JdcloudLavmOptions = {}) {
    this.fetchFn = options.fetch ?? defaultFetch;
    this.nowFn = options.now ?? (() => new Date());
    this.nonceFn = options.nonce ?? (() => randomUUID());
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private credentials(credentials: CloudCredentialValues): { accessKeyId: string; secretAccessKey: string } {
    const accessKeyId = credentials[ACCESS_KEY_FIELD];
    const secretAccessKey = credentials[SECRET_KEY_FIELD];
    if (!accessKeyId || !secretAccessKey) throw new CloudAuthError('缺少京东云 Access Key / Secret Key。');
    return { accessKeyId, secretAccessKey };
  }

  private async request(method: 'GET' | 'POST', region: string, path: string,
    query: Record<string, string | undefined>, credentials: CloudCredentialValues, body?: unknown): Promise<unknown> {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const signed = signJdcloudV2(this.credentials(credentials), {
      method, path, query, body: payload, regionId: region, serviceName: SERVICE, host: HOST,
      date: this.nowFn(), nonce: this.nonceFn(),
    });
    const queryString = buildCanonicalQueryString(query);
    const url = `${ENDPOINT}${path}${queryString ? `?${queryString}` : ''}`;
    let response: FetchResponse;
    try {
      response = await this.fetchFn(url, {
        method, headers: { ...signed.headers, authorization: signed.authorization },
        body: payload || undefined, signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new CloudNetworkError();
    }
    const text = await response.text().catch(() => '');
    let json: unknown = null;
    if (text) { try { json = JSON.parse(text) as unknown; } catch { /* keep null */ } }
    if (!response.ok || hasError(json)) throw this.httpError(response.status, json);
    return json;
  }

  private httpError(status: number, body: unknown): CloudProviderError {
    const code = errorStatus(body, status);
    if (code === 401 || code === 403) return new CloudAuthError();
    if (code === 404) return new CloudNotFoundError();
    if (code === 429) return new CloudRateLimitError();
    if (status >= 500) return new CloudProviderError('provider_error', '京东云平台暂时不可用，请稍后重试。');
    return new CloudProviderError('provider_error', `京东云返回错误（HTTP ${status}）。`);
  }

  async validateCredentials(credentials: CloudCredentialValues, region?: string): Promise<void> {
    await this.listInstances(credentials, region ?? this.metadata.regions[0]?.id ?? '', 1);
  }

  async listInstances(credentials: CloudCredentialValues, region: string, pageSize = 100): Promise<CloudInstance[]> {
    const body = await this.request('GET', region, `/v1/regions/${region}/instances`,
      { pageNumber: '1', pageSize: String(pageSize) }, credentials);
    const instances = resultOf(body).instances;
    if (!Array.isArray(instances)) return [];
    return instances.map((raw) => mapInstance(raw)).filter((instance): instance is CloudInstance => invariant(instance.instanceId));
  }

  async getInstanceDetail(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudInstance> {
    const body = await this.request('GET', region, `/v1/regions/${region}/instances/${encodeURIComponent(instanceId)}`, {}, credentials);
    const raw = resultOf(body).instance;
    if (!raw || typeof raw !== 'object') throw new CloudNotFoundError();
    return mapInstance(raw as JsonObject);
  }

  async listFirewallRules(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudFirewallRule[]> {
    const body = await this.request('GET', region, `/v1/regions/${region}/firewallRule`,
      { instanceId, pageNumber: '1', pageSize: '100' }, credentials);
    const rules = resultOf(body).firewallRules;
    if (!Array.isArray(rules)) return [];
    return rules.map((raw) => mapRule(raw)).filter((rule): rule is CloudFirewallRule => invariant(rule.ruleId) && rule.protocol !== null);
  }

  async ensureFirewallPorts(credentials: CloudCredentialValues, region: string, instanceId: string,
    ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse> {
    const existing = await this.listFirewallRules(credentials, region, instanceId);
    const created: CloudFirewallRule[] = [];
    const alreadyPresent: CloudFirewallRule[] = [];
    for (const port of ports) {
      const providerPort = `${port.port}/${port.port}`;
      const source = port.sourceAddress ?? DEFAULT_SOURCE_CIDR;
      const match = existing.find((rule) => rule.protocol === port.protocol && rule.portRange === providerPort &&
        (rule.sourceAddress ?? DEFAULT_SOURCE_CIDR) === source);
      if (match) { alreadyPresent.push(match); continue; }
      const rule = await this.createFirewallRule(credentials, region, instanceId, port.protocol, providerPort, source, port.remark);
      created.push(rule);
      existing.push(rule);
    }
    return { created, alreadyPresent };
  }

  private async createFirewallRule(credentials: CloudCredentialValues, region: string, instanceId: string,
    protocol: 'TCP' | 'UDP', port: string, sourceAddress: string, remark?: string): Promise<CloudFirewallRule> {
    const body = await this.request('POST', region, `/v1/regions/${region}/firewallRule`, {}, credentials, {
      instanceId, sourceAddress, ruleProtocol: protocol, port, ...(remark ? { remark } : {}),
    });
    const ruleId = resultOf(body).firewallId;
    if (typeof ruleId !== 'string' || !ruleId) throw new CloudProviderError('provider_error', '京东云未能返回新建防火墙规则 ID。');
    return { ruleId, protocol, portRange: port, sourceAddress, remark: remark ?? null };
  }
}

function resultOf(body: unknown): JsonObject {
  if (body && typeof body === 'object' && typeof (body as JsonObject).result === 'object' &&
    (body as JsonObject).result !== null) return (body as JsonObject).result as JsonObject;
  return {};
}

function hasError(body: unknown): boolean {
  return !!body && typeof body === 'object' && (body as JsonObject).error !== undefined && (body as JsonObject).error !== null;
}

function errorStatus(body: unknown, fallback: number): number {
  const error = body && typeof body === 'object' ? (body as JsonObject).error : undefined;
  if (error && typeof error === 'object') {
    const candidate = (error as JsonObject).status ?? (error as JsonObject).code;
    if (typeof candidate === 'number') return candidate;
    if (typeof candidate === 'string') { const parsed = Number(candidate); if (Number.isFinite(parsed)) return parsed; }
  }
  return fallback;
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