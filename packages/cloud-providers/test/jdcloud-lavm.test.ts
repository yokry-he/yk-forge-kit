import { describe, expect, it, vi } from 'vitest';
import { CloudAuthError, CloudNetworkError, CloudNotFoundError, CloudRateLimitError, CloudUnsupportedError } from '../src/index';
import { JdcloudLavmAdapter, type CloudFetch } from '../src/index';

const credentials = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'super-secret' };
const date = new Date('2026-01-19T07:03:00.000Z');
const nonce = '4c3806b3-e51b-8bd8-f492-d99f0492da85';

type QueuedResponse = { ok?: boolean; status?: number; body: unknown };

function fetcher(responses: QueuedResponse[]) {
  const calls: Array<{ url: string; init: { method: string; headers?: Record<string, string>; body?: string } }> = [];
  const fetch: CloudFetch = async (url, init) => {
    calls.push({ url, init: { method: init.method, headers: init.headers, body: init.body } });
    const next = responses.shift();
    if (!next) throw new Error('unexpected extra fetch call');
    return { ok: next.ok ?? true, status: next.status ?? 200, text: async () => JSON.stringify(next.body) };
  };
  return { fetch, calls };
}

function adapter(responses: QueuedResponse[]) {
  const { fetch, calls } = fetcher(responses);
  return { api: new JdcloudLavmAdapter({ fetch, now: () => date, nonce: () => nonce }), calls, fetch };
}

describe('JdcloudLavmAdapter', () => {
  it('maps DescribeInstances fields to the normalized instance shape and signs requests without leaking the secret', async () => {
    const { api, calls } = adapter([{ body: { requestId: 'r1', result: { instances: [
      { instanceId: 'i-abc123', instanceName: 'web-1', regionId: 'cn-north-1', status: 'running', publicIpAddress: '1.2.3.4', innerIpAddress: '10.0.0.4', createdTime: '2026-01-01T00:00:00Z' },
      { instanceId: 'i-def456', instanceName: 'db-1', regionId: 'cn-north-1', status: 'stopped', publicIpAddress: '', innerIpAddress: '', createdTime: '' },
    ], totalCount: 2 } } }]);
    const instances = await api.listInstances(credentials, 'cn-north-1');
    expect(instances).toEqual([
      { instanceId: 'i-abc123', name: 'web-1', region: 'cn-north-1', status: 'running', publicIp: '1.2.3.4', privateIp: '10.0.0.4', osName: null, cpu: null, memoryGb: null, diskGb: null, createdAt: '2026-01-01T00:00:00Z' },
      { instanceId: 'i-def456', name: 'db-1', region: 'cn-north-1', status: 'stopped', publicIp: null, privateIp: null, osName: null, cpu: null, memoryGb: null, diskGb: null, createdAt: null },
    ]);
    const call = calls[0]!;
    expect(call.url).toBe('https://lavm.jdcloud-api.com/v1/regions/cn-north-1/instances?pageNumber=1&pageSize=100');
    expect(call.init.headers?.['x-jdcloud-date']).toBe('20260119T070300Z');
    expect(call.init.headers?.['authorization']).toContain('JDCLOUD2-HMAC-SHA256 Credential=AKIDEXAMPLE/');
    const serialized = JSON.stringify(calls);
    expect(serialized).not.toContain(credentials.secretAccessKey);
  });

  it('maps DescribeInstance and DescribeFirewallRules, dropping non TCP/UDP protocols', async () => {
    const { api, calls } = adapter([
      { body: { result: { instance: { instanceId: 'i-abc123', instanceName: 'web-1', regionId: 'cn-east-1', status: 'running', publicIpAddress: '5.6.7.8', innerIpAddress: '10.1.0.4', createdTime: '2026-02-01T00:00:00Z' } } } },
      { body: { result: { firewallRules: [
        { ruleId: 'fw-1', ruleProtocol: 'TCP', port: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' },
        { ruleId: 'fw-2', ruleProtocol: 'udp', port: '53/53', sourceAddress: '0.0.0.0/0', remark: '' },
        { ruleId: 'fw-3', ruleProtocol: 'ICMP', port: '0', sourceAddress: '0.0.0.0/0', remark: null },
      ], totalCount: 3 } } },
    ]);
    const detail = await api.getInstanceDetail(credentials, 'cn-east-1', 'i-abc123');
    expect(detail.instanceId).toBe('i-abc123'); expect(detail.region).toBe('cn-east-1'); expect(detail.publicIp).toBe('5.6.7.8');
    expect(calls[0]!.url).toBe('https://lavm.jdcloud-api.com/v1/regions/cn-east-1/instances/i-abc123');

    const rules = await api.listFirewallRules(credentials, 'cn-east-1', 'i-abc123');
    expect(calls[1]!.url).toContain('/v1/regions/cn-east-1/firewallRule?instanceId=i-abc123');
    expect(rules).toEqual([
      { ruleId: 'fw-1', protocol: 'TCP', portRange: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' },
      { ruleId: 'fw-2', protocol: 'UDP', portRange: '53/53', sourceAddress: '0.0.0.0/0', remark: null },
    ]);
  });

  it('ensures ports idempotently: existing ports are not recreated, missing ports are (partial set)', async () => {
    const { api, calls } = adapter([
      { body: { result: { firewallRules: [
        { ruleId: 'fw-80', ruleProtocol: 'TCP', port: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' },
      ], totalCount: 1 } } },
      { body: { result: { firewallId: 'fw-443' } } },
    ]);
    const result = await api.ensureFirewallPorts(credentials, 'cn-north-1', 'i-abc123', [
      { protocol: 'TCP', port: '80' },
      { protocol: 'TCP', port: '443', remark: 'https' },
    ]);
    expect(result.alreadyPresent).toEqual([{ ruleId: 'fw-80', protocol: 'TCP', portRange: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' }]);
    expect(result.created).toEqual([{ ruleId: 'fw-443', protocol: 'TCP', portRange: '443/443', sourceAddress: '0.0.0.0/0', remark: 'https' }]);
    expect(calls).toHaveLength(2);
    const create = calls[1]!;
    expect(create.url).toBe('https://lavm.jdcloud-api.com/v1/regions/cn-north-1/firewallRule');
    expect(JSON.parse(create.init.body ?? '{}')).toEqual({ instanceId: 'i-abc123', sourceAddress: '0.0.0.0/0', ruleProtocol: 'TCP', port: '443/443', remark: 'https' });
  });

  it('放行时兼容单端口和已覆盖该端口的区间，并区分协议和来源', async () => {
    const firewallRules = ['80', '443-443', '1024/1055'].map(port =>
      ({ ruleId: 'fw-' + port, ruleProtocol: 'TCP', port, sourceAddress: '0.0.0.0/0' }));
    const { api, calls } = adapter([{ body: { result: { firewallRules } } },
      { body: { result: { firewallId: 'fw-udp' } } }, { body: { result: { firewallId: 'fw-source' } } }]);
    const result = await api.ensureFirewallPorts(credentials, 'cn-north-1', 'i-abc123', [
      { protocol: 'TCP', port: '80' }, { protocol: 'TCP', port: '443' }, { protocol: 'TCP', port: '1050' },
      { protocol: 'UDP', port: '80' }, { protocol: 'TCP', port: '80', sourceAddress: '192.0.2.0/24' },
    ]);
    expect(result.alreadyPresent).toHaveLength(3);
    expect(result.created.map(rule => rule.ruleId)).toEqual(['fw-udp', 'fw-source']);
    expect(calls).toHaveLength(3);
  });

  it('does not create duplicates for the same port within one ensure call', async () => {
    const { api, calls } = adapter([
      { body: { result: { firewallRules: [], totalCount: 0 } } },
      { body: { result: { firewallId: 'fw-80' } } },
    ]);
    const result = await api.ensureFirewallPorts(credentials, 'cn-north-1', 'i-abc123', [
      { protocol: 'TCP', port: '80' }, { protocol: 'TCP', port: '80' },
    ]);
    expect(result.created).toHaveLength(1);
    expect(result.alreadyPresent).toHaveLength(1);
    expect(calls).toHaveLength(2);
  });

  it('validates credentials by issuing a single minimal instance list call', async () => {
    const { api, calls } = adapter([{ body: { result: { instances: [], totalCount: 0 } } }]);
    await api.validateCredentials(credentials);
    expect(calls[0]!.url).toBe('https://lavm.jdcloud-api.com/v1/regions/cn-north-1/instances?pageNumber=1&pageSize=1');
  });

  it('maps HTTP failures to typed errors without echoing the secret key', async () => {
    const { api } = adapter([
      { ok: false, status: 401, body: { error: { status: 401, message: 'bad auth' } } },
      { ok: false, status: 404, body: { error: { status: 404 } } },
      { ok: false, status: 429, body: { error: { status: 429 } } },
    ]);
    await expect(api.listInstances(credentials, 'cn-north-1')).rejects.toBeInstanceOf(CloudAuthError);
    await expect(api.listInstances(credentials, 'cn-north-1')).rejects.toBeInstanceOf(CloudNotFoundError);
    await expect(api.listInstances(credentials, 'cn-north-1')).rejects.toBeInstanceOf(CloudRateLimitError);
    const throwing = fetcher([]);
    const broken = new JdcloudLavmAdapter({ fetch: throwing.fetch, now: () => date, nonce: () => nonce });
    await expect(broken.listInstances(credentials, 'cn-north-1')).rejects.toBeInstanceOf(CloudNetworkError);
  });

  it('rejects missing credentials with an auth error before any network call', async () => {
    const { api, calls } = adapter([]);
    await expect(api.listInstances({}, 'cn-north-1')).rejects.toBeInstanceOf(CloudAuthError);
    await expect(api.validateCredentials({})).rejects.toBeInstanceOf(CloudAuthError);
    expect(calls).toHaveLength(0);
  });
});

describe('CloudUnsupportedError surface', () => {
  it('is a typed export for generic-SSH and unknown providers', () => {
    expect(new CloudUnsupportedError()).toMatchObject({ code: 'unsupported' });
  });
});