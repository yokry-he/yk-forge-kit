import { describe, expect, it } from 'vitest';
import {
  AliyunSwasAdapter, JdcloudLavmAdapter, TencentLighthouseAdapter,
  type CloudErrorDetail, type CloudFetch,
} from '../src/index';

const account = 'FakeExampleAccount';
const secret = 'MockKeyShouldNeverAppear';
const signature = 'af'.repeat(32);
const response = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body),
});

// 同一组断言经过真实适配器的 HTTP 响应解析，包含腾讯云 HTTP 200 和京东云内嵌错误码。
const providers = [{
  provider: 'jdcloud-lavm', Adapter: JdcloudLavmAdapter, region: 'cn-north-1', status: 403,
  credentials: { accessKeyId: account, secretAccessKey: secret },
  error: (code: string, message: string) => ({ error: { code, message, status: 403 } }),
  missing: { result: {} },
  empty: { result: { firewallRules: [] } },
  list: 'lavm:describeInstances', detail: 'lavm:describeInstance',
  firewall: 'lavm:describeFirewallRules', create: 'lavm:createFirewallRule',
  codes: {
    invalid_credentials: 'InvalidAccessKeyId', signature_mismatch: 'SignatureDoesNotMatch',
    missing_permission: 'AccessDenied', clock_skew: 'RequestTimeTooSkewed', key_expired_or_disabled: 'AccessKeyDisabled',
    rate_limited: 'Throttling', region_or_service_not_enabled: 'RegionNotEnabled', not_found: 'InstanceNotFound',
  },
}, {
  provider: 'tencent-lighthouse', Adapter: TencentLighthouseAdapter, region: 'ap-shanghai', status: 200,
  credentials: { secretId: account, secretKey: secret },
  error: (Code: string, Message: string) => ({ Response: { Error: { Code, Message } } }),
  missing: { Response: { InstanceSet: [] } },
  empty: { Response: { FirewallRuleSet: [] } },
  list: 'lighthouse:DescribeInstances', detail: 'lighthouse:DescribeInstances',
  firewall: 'lighthouse:DescribeFirewallRules', create: 'lighthouse:CreateFirewallRules',
  codes: {
    invalid_credentials: 'AuthFailure.SecretIdNotFound', signature_mismatch: 'AuthFailure.SignatureFailure',
    missing_permission: 'UnauthorizedOperation.CAM', clock_skew: 'AuthFailure.SignatureExpire',
    key_expired_or_disabled: 'AuthFailure.TokenExpired', rate_limited: 'RequestLimitExceeded.Action',
    region_or_service_not_enabled: 'UnsupportedRegion', not_found: 'ResourceNotFound.InstanceId',
  },
}, {
  provider: 'aliyun-swas', Adapter: AliyunSwasAdapter, region: 'cn-shanghai', status: 403,
  credentials: { accessKeyId: account, accessKeySecret: secret },
  error: (Code: string, Message: string) => ({ Code, Message }),
  missing: { Instances: [] },
  empty: { FirewallRules: [] },
  list: 'swas:ListInstances', detail: 'swas:ListInstances',
  firewall: 'swas:ListFirewallRules', create: 'swas:CreateFirewallRule',
  codes: {
    invalid_credentials: 'InvalidAccessKeyId.NotFound', signature_mismatch: 'IncompleteSignature',
    missing_permission: 'Forbidden.RAM', clock_skew: 'InvalidTimeStamp.Expired',
    key_expired_or_disabled: 'Forbidden.AccessKeyDisabled', rate_limited: 'Throttling.User',
    region_or_service_not_enabled: 'RegionIdNotMatchHost', not_found: 'InvalidInstanceId.NotFound',
  },
}] as const;

for (const item of providers) {
  const { Adapter, provider, credentials, region, status, error, codes, list, detail, firewall, create } = item;
  describe(provider, () => {
    const api = (code: string, message = '') => new Adapter({ fetch: async () => response(status, error(code, message)) });

    it.each(Object.entries(codes))('校验账号时识别 %s', async (reason, providerCode) => {
      const expected: CloudErrorDetail = {
        reason: reason as CloudErrorDetail['reason'], provider, providerCode, action: list, httpStatus: status,
      };
      await expect(api(providerCode).validateCredentials(credentials)).rejects.toMatchObject({ detail: expected });
    });

    it('网络错误与非 JSON 网关错误保留厂商和操作，丢弃原始异常', async () => {
      const offline = new Adapter({ fetch: async () => { throw new Error(secret); } });
      const failed = offline.listInstances(credentials, region);
      await expect(failed).rejects.toMatchObject({
        code: 'network_unavailable', detail: { provider, action: list, reason: 'network_unavailable', httpStatus: null },
      });
      await expect(failed).rejects.not.toThrow(secret);
      const gateway = new Adapter({ fetch: async () => ({ ok: false, status: 502, text: async () => secret }) });
      await expect(gateway.listInstances(credentials, region)).rejects.toMatchObject({
        detail: { provider, action: list, reason: 'provider_error', providerCode: 'HTTP 502', httpStatus: 502 },
      });
    });

    it('从拒绝信息中提取具体权限，忽略用户、请求头和资源信息', async () => {
      const message = `User:${account} is not authorized to perform: ${firewall} on i-private, Authorization: ${signature}`;
      const failed = api(codes.missing_permission, message).listInstances(credentials, region);
      await expect(failed).rejects.toMatchObject({
        code: 'auth_failed', detail: { provider, reason: 'missing_permission', action: firewall },
      });
      await expect(failed).rejects.not.toThrow(/FakeExampleAccount|i-private|Authorization/);
    });

    it('详情没有匹配实例时返回对应操作和资源不存在原因', async () => {
      const fetch: CloudFetch = async () => response(200, item.missing);
      await expect(new Adapter({ fetch }).getInstanceDetail(credentials, region, 'i')).rejects.toMatchObject({
        code: 'not_found', detail: { provider, action: detail, reason: 'not_found' },
      });
    });

    it('操作缺失时区分实例详情、防火墙读和防火墙写', async () => {
      const denied = api(codes.missing_permission);
      await expect(denied.getInstanceDetail(credentials, region, 'i')).rejects.toMatchObject({ detail: { action: detail } });
      await expect(denied.listFirewallRules(credentials, region, 'i')).rejects.toMatchObject({ detail: { action: firewall } });
      const replies = [response(200, item.empty), response(status, error(codes.missing_permission, ''))];
      const fetch: CloudFetch = async () => replies.shift()!;
      await expect(new Adapter({ fetch }).ensureFirewallPorts(credentials, region, 'i', [{ protocol: 'TCP', port: '443' }]))
        .rejects.toMatchObject({ detail: { action: create, reason: 'missing_permission' } });
    });

    it.each([account, secret, signature])('不回显错误码或操作名中夹带的凭据及签名 %#', async value => {
      const action = list.split(':')[0] + ':Read' + value;
      const failed = api('AccessDenied.' + value, 'permission denied ' + action).validateCredentials(credentials);
      await expect(failed).rejects.toMatchObject({
        detail: { reason: 'missing_permission', providerCode: `HTTP ${status}`, action: list },
      });
      await failed.catch(error => {
        expect(JSON.stringify(error)).not.toContain(value);
        expect(String(error)).not.toContain(value);
      });
    });
  });
}

it.each([
  ['当前用户没有权限执行 lavm:describeInstances', 'missing_permission'],
  ['IAM rejected this request', 'missing_permission'],
  ['The request has expired', 'clock_skew'],
  ['The request signature does not match', 'signature_mismatch'],
  ['Access Key ID does not exist', 'invalid_credentials'],
  ['AccessKey 已停用', 'key_expired_or_disabled'],
  ['该地域未开通服务', 'region_or_service_not_enabled'],
  ['未开通该服务', 'region_or_service_not_enabled'],
  ['当前账号没有开通', 'region_or_service_not_enabled'],
  ['请求过于频繁', 'rate_limited'],
])('京东云仅返回数字错误码时解析文案 %s', async (message, reason) => {
  const fetch: CloudFetch = async () => response(200, { error: { code: 403, status: 'Forbidden', message } });
  await expect(new JdcloudLavmAdapter({ fetch }).validateCredentials(providers[0].credentials)).rejects.toMatchObject({
    detail: { reason, httpStatus: 200, providerCode: 'Forbidden', action: providers[0].list },
  });
});

it.each(['AuthFailure.InvalidSecretId', 'AuthFailure.TokenFailure', 'AuthFailure.InvalidToken'])(
  '腾讯云 403 中的 %s 优先识别为凭据问题', async Code => {
    const fetch: CloudFetch = async () => response(403, { Response: { Error: { Code } } });
    await expect(new TencentLighthouseAdapter({ fetch }).validateCredentials(providers[1].credentials))
      .rejects.toMatchObject({ detail: { reason: 'invalid_credentials' } });
  });

it.each(['SignatureDoesNotMatch', '签名不一致', 'The signature is invalid'])(
  '京东云 AccessDenied 带有具体签名错误 %s 时优先解析', async message => {
    const fetch: CloudFetch = async () => response(403, { error: { code: 'AccessDenied', message } });
    await expect(new JdcloudLavmAdapter({ fetch }).validateCredentials(providers[0].credentials))
      .rejects.toMatchObject({ detail: { reason: 'signature_mismatch' } });
  });

it.each([0, 4070])('操作名不能泄露带分隔符或跨越截断位置的密钥前缀（偏移 %d）', async offset => {
  const secretAccessKey = 'MockKey.private/abc';
  const fetch: CloudFetch = async () => response(403, { error: { message: ' '.repeat(offset) + 'IAM denied lavm:' + secretAccessKey } });
  await expect(new JdcloudLavmAdapter({ fetch }).validateCredentials({ accessKeyId: account, secretAccessKey }))
    .rejects.toMatchObject({ detail: { action: 'lavm:describeInstances' } });
});

describe('京东云真实网关文案', () => {
  const credentials = { accessKeyId: account, secretAccessKey: secret };
  const cases = [
    [403, { error: { code: 403, status: 'HTTP_FORBIDDEN', message: 'You are not authorized to perform (lavm:describeInstances) on resource (*) [IAM] [gw]' } }, 'missing_permission'],
    [401, { error: { code: 401, status: 'ACCESS_ERROR', message: 'sign result is not same [gw]' } }, 'signature_mismatch'],
    [403, { error: { code: 403, status: 'HTTP_FORBIDDEN', message: 'secret key is null [gw]' } }, 'invalid_credentials'],
  ] as const;
  it.each(cases)('HTTP %s %# -> %s', async (status, body, reason) => {
    const fetch: CloudFetch = async () => response(status, body);
    const adapter = new JdcloudLavmAdapter({ fetch });
    const error = await adapter.listInstances(credentials, 'cn-north-1').catch((e: unknown) => e) as { detail?: CloudErrorDetail };
    expect(error.detail?.reason).toBe(reason);
    expect(error.detail?.action).toBe('lavm:describeInstances');
  });
});
