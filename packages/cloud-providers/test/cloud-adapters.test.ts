import { describe, expect, it } from 'vitest';
import {
  AliyunSwasAdapter, TencentLighthouseAdapter, CloudAuthError, CloudNetworkError, CloudNotFoundError,
  CloudProviderError, CloudRateLimitError, CloudUnsupportedError, type CloudFetch,
} from '../src/index';

const date = new Date('2026-01-19T22:03:00.789Z');
const createdAt = '2026-01-01T11:11:11.123Z';
const source = '0.0.0.0/0';
const http = { protocol: 'TCP', port: '80' } as const;
const https = { protocol: 'TCP', port: '443', remark: '网站入口' } as const;
const tc = { secretId: 'TCExampleAccount', secretKey: 'tc-example-secret' };
const ali = { accessKeyId: 'AliExampleAccount', accessKeySecret: 'ali-example-secret' };

// 每次请求只消费一条响应，遗漏翻页或额外写入都会改变后续请求序列。
function mockHttp(...responses: { body: unknown; status?: number }[]) {
  const calls: Array<{ url: URL; init: Parameters<CloudFetch>[1] }> = [];
  let seq = 0;
  const fetch: CloudFetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    const response = responses.shift();
    if (!response) throw new Error('没有更多模拟响应');
    const status = response.status ?? 200;
    return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(response.body) };
  };
  return { calls, options: { fetch, now: () => date, nonce: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` } };
}

const tencent = (data: object) => ({ body: { Response: { RequestId: 'req', ...data } } });
const aliyun = (data: object, status = 200) => ({ status, body: { RequestId: 'req', ...data } });
const instance = {
  instanceId: 'i-web', name: '网站', publicIp: '192.0.2.1', privateIp: '10.0.0.1',
  osName: 'Ubuntu', cpu: 2, memoryGb: 4, diskGb: 60, createdAt,
};

describe('腾讯云 Lighthouse', () => {
  const region = 'ap-shanghai';
  const raw = {
    InstanceId: 'i-web', InstanceName: '网站', InstanceState: 'RUNNING',
    PublicAddresses: ['192.0.2.1', '192.0.2.2'], PrivateAddresses: ['10.0.0.1', '10.0.0.2'],
    CPU: 2, Memory: 4, SystemDisk: { DiskSize: 60 }, OsName: 'Ubuntu', CreatedTime: createdAt,
  };
  const allow = { Protocol: 'TCP', Port: '80', CidrBlock: source, Action: 'ACCEPT', FirewallRuleDescription: 'http' };

  it('校验凭据只查默认地域首页，签名日期与秒级时间戳均按 UTC', async () => {
    const { options, calls } = mockHttp(tencent({ InstanceSet: [raw], TotalCount: 10 }));
    await new TencentLighthouseAdapter(options).validateCredentials(tc);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url.href).toBe('https://lighthouse.tencentcloudapi.com/');
    expect(init).toMatchObject({
      method: 'POST', signal: expect.any(AbortSignal),
      headers: {
        host: url.host, 'content-type': 'application/json; charset=utf-8',
        'x-tc-action': 'DescribeInstances', 'x-tc-version': '2020-03-24', 'x-tc-region': 'ap-guangzhou',
        'x-tc-timestamp': String(Math.floor(date.getTime() / 1000)),
        authorization: expect.stringMatching(/^TC3-HMAC-SHA256 Credential=TCExampleAccount\/2026-01-19\/lighthouse\/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=[a-f0-9]{64}$/),
      },
    });
    expect(JSON.parse(init.body!)).toEqual({ Offset: 0, Limit: 1 });
    expect(JSON.stringify(calls)).not.toContain(tc.secretKey);
  });

  it('按实际条数翻页，映射实例状态与规格，详情只返回指定实例', async () => {
    const states = ['PENDING', 'LAUNCH_FAILED', 'SHUTDOWN', 'TERMINATING', 'FREEZING', 'FUTURE_STATE'];
    const rest = states.map(InstanceState => ({ InstanceId: InstanceState, InstanceName: '测试', InstanceState, CreatedTime: 'invalid' }));
    const { options, calls } = mockHttp(
      tencent({ InstanceSet: [raw], TotalCount: 7 }), tencent({ InstanceSet: rest, TotalCount: 7 }),
      tencent({ InstanceSet: [raw], TotalCount: 1 }), tencent({ InstanceSet: [], TotalCount: 0 }),
    );
    const api = new TencentLighthouseAdapter(options);
    const list = await api.listInstances(tc, region);
    expect(list[0]).toEqual({ ...instance, region, status: 'running' });
    expect(list[1]).toMatchObject({ publicIp: null, privateIp: null, createdAt: null, cpu: null, memoryGb: null, diskGb: null });
    expect(list.slice(1).map(i => i.status)).toEqual(['creating', 'failed', 'deleting', 'deleting', 'suspended', 'future_state']);
    expect(await api.getInstanceDetail(tc, region, 'i-web')).toEqual(list[0]);
    await expect(api.getInstanceDetail(tc, region, 'i-missing')).rejects.toBeInstanceOf(CloudNotFoundError);
    expect(calls.map(c => JSON.parse(c.init.body!))).toEqual([
      { Offset: 0, Limit: 100 }, { Offset: 1, Limit: 100 }, { InstanceIds: ['i-web'] }, { InstanceIds: ['i-missing'] },
    ]);
    for (const call of calls) expect(call.init.headers).toMatchObject({ 'x-tc-action': 'DescribeInstances', 'x-tc-region': region });
  });

  it('防火墙按原始条数分页，排除拒绝规则及不支持的协议，生成稳定的规则 ID', async () => {
    const first = tencent({ TotalCount: 4, FirewallRuleSet: [
      { ...allow, Protocol: 'ICMP' }, { ...allow, Action: 'DROP' }, { ...allow, Protocol: 'ALL' },
    ] });
    const last = tencent({ TotalCount: 4, FirewallRuleSet: [allow] });
    const { options, calls } = mockHttp(first, last, first, last);
    const api = new TencentLighthouseAdapter(options);
    const rules = await api.listFirewallRules(tc, region, 'i-web');
    expect(rules).toEqual([{ ruleId: expect.stringMatching(/.+/), protocol: 'TCP', portRange: '80', sourceAddress: source, remark: 'http' }]);
    expect(await api.listFirewallRules(tc, region, 'i-web')).toEqual(rules);
    expect(calls[1]!.init.headers?.['x-tc-action']).toBe('DescribeFirewallRules');
    expect(JSON.parse(calls[1]!.init.body!)).toEqual({ InstanceId: 'i-web', Offset: 3, Limit: 100 });
  });

  it('只放行缺失端口，同一批次和重复调用都不重复写入', async () => {
    const existing = [allow, { ...allow, Port: '443', Action: 'DROP' }];
    const { options, calls } = mockHttp(
      tencent({ FirewallRuleSet: existing, TotalCount: 2 }), tencent({}),
      tencent({ FirewallRuleSet: [...existing, { ...allow, Port: '443-443' }], TotalCount: 3 }),
    );
    const api = new TencentLighthouseAdapter(options);
    const result = await api.ensureFirewallPorts(tc, region, 'i-web', [http, https, https]);
    expect(result.created).toMatchObject([{ protocol: 'TCP', portRange: '443', sourceAddress: source, remark: '网站入口' }]);
    expect(result.alreadyPresent).toHaveLength(2);
    const retry = await api.ensureFirewallPorts(tc, region, 'i-web', [http, https]);
    expect(retry.created).toEqual([]);
    expect(retry.alreadyPresent).toHaveLength(2);
    expect(calls).toHaveLength(3);
    expect(calls[1]!.init.headers?.['x-tc-action']).toBe('CreateFirewallRules');
    expect(JSON.parse(calls[1]!.init.body!)).toEqual({
      InstanceId: 'i-web', FirewallRules: [{ Protocol: 'TCP', Port: '443', CidrBlock: source, Action: 'ACCEPT', FirewallRuleDescription: '网站入口' }],
    });
  });

  it('区分来源网段，并把并发创建导致的重复规则归入已存在', async () => {
    const { options, calls } = mockHttp(tencent({ FirewallRuleSet: [allow], TotalCount: 1 }),
      tencent({ Error: { Code: 'InvalidParameter.FirewallRulesDuplicated' } }));
    const result = await new TencentLighthouseAdapter(options).ensureFirewallPorts(tc, region, 'i-web', [
      { ...http, sourceAddress: '192.0.2.0/24' },
    ]);
    expect(result.created).toEqual([]);
    expect(result.alreadyPresent).toMatchObject([{ sourceAddress: '192.0.2.0/24' }]);
    expect(JSON.parse(calls[1]!.init.body!).FirewallRules[0].CidrBlock).toBe('192.0.2.0/24');
  });
});

describe('阿里云 SWAS', () => {
  const region = 'cn-shanghai';
  const raw = {
    InstanceId: 'i-web', InstanceName: '网站', Status: 'Running', RegionId: region,
    PublicIpAddress: '192.0.2.1', InnerIpAddress: '10.0.0.1',
    ResourceSpec: { Cpu: 2, Memory: 4, DiskSize: 60 }, Image: { ImageName: 'Ubuntu', OsType: 'Linux' }, CreationTime: createdAt,
  };
  const allow = { RuleId: 'r-http', RuleProtocol: 'TCP', Port: '80/80', Policy: 'accept', SourceCidrIp: source, Remark: 'http' };

  it('只取默认地域首页校验，RPC 参数放入查询串，请求正文为空', async () => {
    const { options, calls } = mockHttp(aliyun({ Instances: [raw], TotalCount: 10 }));
    await new AliyunSwasAdapter(options).validateCredentials(ali);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url.origin).toBe('https://swas.cn-hangzhou.aliyuncs.com');
    expect(url.pathname).toBe('/');
    expect(Object.fromEntries(url.searchParams)).toEqual({ RegionId: 'cn-hangzhou', PageNumber: '1', PageSize: '1' });
    expect(init.body ?? '').toBe('');
    expect(init).toMatchObject({
      method: 'POST', signal: expect.any(AbortSignal),
      headers: {
        host: url.host, 'x-acs-action': 'ListInstances', 'x-acs-version': '2020-06-01',
        'x-acs-date': '2026-01-19T22:03:00Z', 'x-acs-signature-nonce': '00000000-0000-4000-8000-000000000001',
        'x-acs-content-sha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        authorization: expect.stringMatching(/^ACS3-HMAC-SHA256 Credential=AliExampleAccount,SignedHeaders=host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version,Signature=[a-f0-9]{64}$/),
      },
    });
    expect(JSON.stringify(calls)).not.toContain(ali.accessKeySecret);
  });

  it('发送请求前拒绝目录外的地域和带路径的主机注入', async () => {
    const { options, calls } = mockHttp();
    const api = new AliyunSwasAdapter(options);
    for (const invalid of ['cn-nowhere', 'cn-shanghai.example.org/']) {
      await expect(api.listInstances(ali, invalid)).rejects.toMatchObject({ code: 'provider_error', message: '阿里云地域无效或与接入地址不匹配。' });
    }
    expect(calls).toHaveLength(0);
  });

  it('逐页生成 nonce，映射实例字段，详情按 JSON 编码的实例 ID 过滤', async () => {
    const states = ['Pending', 'Resetting', 'Upgrading', 'Disabled', 'FutureStatus'];
    const rest = states.map(Status => ({ InstanceId: Status, InstanceName: '测试', Status, RegionId: region }));
    const { options, calls } = mockHttp(
      aliyun({ Instances: [raw], TotalCount: 6 }), aliyun({ Instances: rest, TotalCount: 6 }),
      aliyun({ Instances: [raw], TotalCount: 1 }), aliyun({ Instances: [], TotalCount: 0 }),
    );
    const api = new AliyunSwasAdapter(options);
    const list = await api.listInstances(ali, region);
    expect(list[0]).toEqual({ ...instance, region, status: 'running' });
    expect(list[1]).toMatchObject({ publicIp: null, privateIp: null, createdAt: null, cpu: null, memoryGb: null, diskGb: null });
    expect(list.slice(1).map(i => i.status)).toEqual(['pending', 'rebuilding', 'rebuilding', 'suspended', 'futurestatus']);
    expect(await api.getInstanceDetail(ali, region, 'i-web')).toEqual(list[0]);
    await expect(api.getInstanceDetail(ali, region, 'i-missing')).rejects.toBeInstanceOf(CloudNotFoundError);
    expect(calls).toHaveLength(4);
    expect(new Set(calls.map(c => c.init.headers?.['x-acs-signature-nonce'])).size).toBe(4);
    for (const { url, init } of calls) {
      expect(url.host).toBe('swas.cn-shanghai.aliyuncs.com');
      expect(url.searchParams.get('RegionId')).toBe(region);
      expect(init.headers).toMatchObject({ host: url.host, 'x-acs-action': 'ListInstances' });
    }
    expect(calls.slice(0, 2).map(c => c.url.search)).toEqual([
      '?PageNumber=1&PageSize=100&RegionId=cn-shanghai', '?PageNumber=2&PageSize=100&RegionId=cn-shanghai',
    ]);
    expect(calls[2]!.url.searchParams.get('InstanceIds')).toBe('["i-web"]');
  });

  it('分页后拆分双协议规则并保留端口范围，忽略拒绝和 ICMPv6 规则', async () => {
    const { options, calls } = mockHttp(
      aliyun({ TotalCount: 3, FirewallRules: [{ ...allow, RuleProtocol: 'TCP+UDP', Port: '1024/1055' }] }),
      aliyun({ TotalCount: 3, FirewallRules: [{ ...allow, Policy: 'drop' }, { ...allow, RuleProtocol: 'ICMPv6' }] }),
    );
    const rules = await new AliyunSwasAdapter(options).listFirewallRules(ali, region, 'i-web');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.init.headers?.['x-acs-action']).toBe('ListFirewallRules');
    expect(Object.fromEntries(calls[1]!.url.searchParams)).toEqual({ RegionId: region, PageNumber: '2', PageSize: '100', InstanceId: 'i-web' });
    expect(rules.map(rule => rule.protocol).sort()).toEqual(['TCP', 'UDP']);
    for (const rule of rules) expect(rule).toMatchObject({ ruleId: expect.stringMatching(/.+/), portRange: '1024/1055', sourceAddress: source, remark: 'http' });
  });

  it('创建请求使用单端口范围和 RFC3986 编码，重试时识别单端口写法', async () => {
    const drop = { ...allow, RuleId: 'r-drop', Port: '443', Policy: 'drop' };
    const { options, calls } = mockHttp(
      aliyun({ TotalCount: 2, FirewallRules: [allow, drop] }), aliyun({ FirewallId: 'r-tls' }),
      aliyun({ TotalCount: 2, FirewallRules: [allow, { ...allow, RuleId: 'r-tls', Port: '443' }] }),
    );
    const api = new AliyunSwasAdapter(options);
    const ports = [http, { ...https, remark: "HTTPS !'()*" }];
    const result = await api.ensureFirewallPorts(ali, region, 'i-web', ports);
    expect(result.created).toMatchObject([{ ruleId: 'r-tls', protocol: 'TCP', portRange: '443/443', sourceAddress: source }]);
    expect(result.alreadyPresent).toMatchObject([{ ruleId: 'r-http' }]);
    const retry = await api.ensureFirewallPorts(ali, region, 'i-web', ports);
    expect(retry.created).toEqual([]);
    expect(retry.alreadyPresent).toHaveLength(2);
    expect(calls).toHaveLength(3);
    const { url, init } = calls[1]!;
    expect(init.headers?.['x-acs-action']).toBe('CreateFirewallRule');
    expect(url.search).toContain('Remark=HTTPS%20%21%27%28%29%2A');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ InstanceId: 'i-web', RegionId: region, Port: '443/443', RuleProtocol: 'TCP' });
    expect(url.searchParams.has('SourceCidrIp')).toBe(false);
  });

  it('请求包含指定来源时整批拒绝，避免先开放其他端口', async () => {
    const { options, calls } = mockHttp(aliyun({ TotalCount: 0, FirewallRules: [] }));
    const api = new AliyunSwasAdapter(options);
    await expect(api.ensureFirewallPorts(ali, region, 'i-web', [http, { ...https, sourceAddress: '192.0.2.0/24' }]))
      .rejects.toBeInstanceOf(CloudUnsupportedError);
    expect(calls.some(c => c.init.headers?.['x-acs-action'] === 'CreateFirewallRule')).toBe(false);
  });

  it('并发写入遇到重复规则时视为已存在', async () => {
    const { options } = mockHttp(aliyun({ TotalCount: 0, FirewallRules: [] }), aliyun({ Code: 'FirewallRuleAlreadyExist' }, 400));
    const result = await new AliyunSwasAdapter(options).ensureFirewallPorts(ali, region, 'i-web', [http]);
    expect(result.created).toEqual([]);
    expect(result.alreadyPresent).toMatchObject([{ protocol: 'TCP', sourceAddress: source }]);
  });
});

describe('厂商错误转换与凭据保护', () => {
  const tcRegion = '腾讯云地域无效或该地域未开通轻量应用服务器。';
  const aliRegion = '阿里云地域无效或与接入地址不匹配。';
  const tcAuth = '腾讯云凭据无效。';
  const aliAuth = '阿里云凭据无效。';

  const tcDenied = '腾讯云拒绝了操作 lighthouse:DescribeInstances，当前凭据缺少该权限。';
  const aliDenied = '阿里云拒绝了操作 swas:ListInstances，当前凭据缺少该权限。';

  it.each([
    [200, 'AuthFailure.SecretIdNotFound', CloudAuthError, tcAuth],
    [200, 'AuthFailure.SignatureFailure', CloudAuthError, '腾讯云请求签名不匹配。'],
    [200, 'UnauthorizedOperation', CloudAuthError, tcDenied],
    [401, 'Other', CloudAuthError, tcAuth],
    [403, 'Other', CloudAuthError, tcDenied],
    [200, 'RequestLimitExceeded.Action', CloudRateLimitError],
    [429, 'Other', CloudRateLimitError],
    [200, 'ResourceNotFound.InstanceId', CloudNotFoundError],
    [200, 'AuthFailure.InvalidRegion', CloudProviderError, tcRegion],
    [200, 'UnsupportedRegion', CloudProviderError, tcRegion],
    [200, 'InvalidParameterValue.Region', CloudProviderError, tcRegion],
    [200, 'InvalidParameter.Region', CloudProviderError, tcRegion],
    [502, 'Other', CloudProviderError, '腾讯云平台暂时不可用，请稍后重试。'],
    [200, 'UnknownCode', CloudProviderError, '腾讯云返回错误（UnknownCode）。'],
    [200, tc.secretKey, CloudProviderError, undefined],
  ] as const)('腾讯云 HTTP %i，Response.Error.Code 为 %s', async (...[status, Code, ErrorClass, message]) => {
    const { options } = mockHttp({ ...tencent({ Error: { Code, Message: JSON.stringify(tc) } }), status });
    const result = new TencentLighthouseAdapter(options).validateCredentials(tc);
    await expect(result).rejects.toBeInstanceOf(ErrorClass);
    if (message) await expect(result).rejects.toMatchObject({ message, code: ErrorClass === CloudAuthError ? 'auth_failed' : 'provider_error' });
    await expect(result).rejects.not.toThrow(/TCExampleAccount|tc-example-secret/);
  });

  it.each([
    [401, 'Other', CloudAuthError, aliAuth],
    [400, 'InvalidAccessKeyId.NotFound', CloudAuthError, aliAuth],
    [400, 'SignatureDoesNotMatch', CloudAuthError, '阿里云请求签名不匹配。'],
    [400, 'IncompleteSignature', CloudAuthError, '阿里云请求签名不匹配。'],
    [403, 'Forbidden.RAM', CloudAuthError, aliDenied],
    [400, 'NoPermission', CloudAuthError, aliDenied],
    [400, 'InvalidSecurityToken.Expired', CloudAuthError, '阿里云密钥已过期或被停用。'],
    [429, 'Other', CloudRateLimitError],
    [400, 'Throttling.User', CloudRateLimitError],
    [404, 'Other', CloudNotFoundError],
    [400, 'InvalidInstanceId.NotFound', CloudNotFoundError],
    [400, 'RegionIdNotMatchHost', CloudProviderError, aliRegion],
    [400, 'InvalidRegion.Unsupported', CloudProviderError, aliRegion],
    [400, 'InvalidRegionId.NotFound', CloudProviderError, aliRegion],
    [400, 'FirewallRuleLimitExceed', CloudProviderError, '该实例的防火墙规则数量已达上限。'],
    [403, 'FirewallRuleLimitExceed', CloudProviderError, '该实例的防火墙规则数量已达上限。'],
    [503, 'Other', CloudProviderError, '阿里云平台暂时不可用，请稍后重试。'],
    [400, 'UnknownCode', CloudProviderError, '阿里云返回错误（UnknownCode）。'],
    [400, ali.accessKeySecret, CloudProviderError, undefined],
  ] as const)('阿里云 HTTP %i，Code 为 %s', async (...[status, Code, ErrorClass, message]) => {
    const { options } = mockHttp(aliyun({ Code, Message: JSON.stringify(ali) }, status));
    const result = new AliyunSwasAdapter(options).validateCredentials(ali);
    await expect(result).rejects.toBeInstanceOf(ErrorClass);
    if (message) await expect(result).rejects.toMatchObject({ message, code: ErrorClass === CloudAuthError ? 'auth_failed' : 'provider_error' });
    await expect(result).rejects.not.toThrow(/AliExampleAccount|ali-example-secret/);
  });

  it('列表响应缺少规则字段时不会将其当作空列表并写入', async () => {
    const { calls, options } = mockHttp(tencent({}), aliyun({}));
    const lighthouse = new TencentLighthouseAdapter(options);
    const swas = new AliyunSwasAdapter(options);
    await expect(lighthouse.ensureFirewallPorts(tc, 'ap-shanghai', 'i-web', [http])).rejects.toMatchObject({ code: 'provider_error' });
    await expect(swas.ensureFirewallPorts(ali, 'cn-shanghai', 'i-web', [http])).rejects.toMatchObject({ code: 'provider_error' });
    expect(calls).toHaveLength(2);
  });

  it('未达到总数就出现空页时停止，不能根据不完整清单放行端口', async () => {
    const { calls, options } = mockHttp(tencent({ TotalCount: 1, FirewallRuleSet: [] }));
    await expect(new TencentLighthouseAdapter(options).ensureFirewallPorts(tc, 'ap-shanghai', 'i-web', [http]))
      .rejects.toMatchObject({ code: 'provider_error' });
    expect(calls).toHaveLength(1);
  });

  it('凭据缺失时不出网，连接失败时抛出统一的网络异常', async () => {
    const { calls, options } = mockHttp();
    const lighthouse = new TencentLighthouseAdapter(options);
    const swas = new AliyunSwasAdapter(options);
    await expect(lighthouse.validateCredentials({ secretId: tc.secretId })).rejects.toBeInstanceOf(CloudAuthError);
    await expect(swas.validateCredentials({ accessKeySecret: ali.accessKeySecret })).rejects.toBeInstanceOf(CloudAuthError);
    expect(calls).toHaveLength(0);
    await expect(lighthouse.validateCredentials(tc)).rejects.toBeInstanceOf(CloudNetworkError);
    await expect(swas.validateCredentials(ali)).rejects.toBeInstanceOf(CloudNetworkError);
  });
});
