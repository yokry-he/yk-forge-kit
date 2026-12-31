import type { CloudCredentialValues } from '@forgekit/contracts';
import {
  CloudAuthError, CloudNetworkError, CloudNotFoundError, CloudProviderError, CloudRateLimitError,
  type CloudErrorDetail,
} from './errors.js';

type Reason = CloudErrorDetail['reason'];
export interface CloudRequestContext {
  provider: CloudErrorDetail['provider'];
  /** 适配器调用时提供的操作名，不能来自用户参数。 */
  action: string;
  credentials: CloudCredentialValues;
}

const providers = {
  'jdcloud-lavm': { service: 'lavm', name: '京东云', region: '京东云地域无效或该地域未开通轻量云主机。' },
  'tencent-lighthouse': { service: 'lighthouse', name: '腾讯云', region: '腾讯云地域无效或该地域未开通轻量应用服务器。' },
  'aliyun-swas': { service: 'swas', name: '阿里云', region: '阿里云地域无效或与接入地址不匹配。' },
};

// 三家签名均为 64 位十六进制。即使厂商把凭据或签名拼进合法格式的错误码，也不能回显。
function sensitive(value: string, credentials: CloudCredentialValues) {
  return /[a-f0-9]{64}|authorization/i.test(value)
    || Object.values(credentials).some(secret => secret && value.toLowerCase().includes(secret.toLowerCase()));
}

function safeCode(code: string, status: number | null, credentials: CloudCredentialValues): string {
  return /^[A-Za-z][A-Za-z0-9._-]{0,127}$/.test(code) && !sensitive(code, credentials)
    ? code : status === null ? 'Unavailable' : `HTTP ${status}`;
}

function safeAction(service: string, message: string, context: CloudRequestContext) {
  // 先抹掉整段凭据，避免带分隔符的密钥在动作正则中截断后泄露前缀。
  for (const secret of Object.values(context.credentials)) {
    if (secret) message = message.replaceAll(secret, '-');
  }
  message = message.slice(0, 4096);
  // 限定到当前服务，避免把 User:xxx、请求头、资源 ID 或 URL 误作 IAM 动作。
  for (const [candidate] of message.matchAll(/(?<![A-Za-z0-9_-])(?:lavm|lighthouse|swas):[A-Za-z0-9_*]{1,96}(?![A-Za-z0-9_*-])/gi)) {
    if (candidate.toLowerCase().startsWith(service + ':') && !sensitive(candidate, context.credentials)) return candidate;
  }
  return `${service}:${context.action}`;
}

/** 先识别具体错误码，再看文案和 HTTP 状态。腾讯云可能在 HTTP 200 中返回失败。 */
function classify(code: string, message: string, status: number | null): Reason {
  if (code === 'FirewallRuleLimitExceed') return 'provider_error';
  if (/RequestLimitExceeded|Throttl|TooManyRequests|RateLimitExceeded/i.test(code) || status === 429) return 'rate_limited';
  if (/InvalidRegion|UnsupportedRegion|RegionIdNotMatchHost|InvalidParameter(Value)?\.Region/i.test(code)
    || /(?:Region|Service)Not(Enabled|Open|Activated|Supported|Available|Subscribed)/i.test(code)) {
    return 'region_or_service_not_enabled';
  }
  if (/SignatureExpire|RequestTimeTooSkewed|InvalidTimeStamp|RequestExpired|ExpiredRequest|ClockSkew/i.test(code)) return 'clock_skew';
  if (/Signature(Failure|DoesNotMatch|Mismatch|Invalid)|InvalidSignature|IncompleteSignature/i.test(code)) return 'signature_mismatch';
  if (/(Key(Id)?|Token|SecretId)[._-]?(Disabled|Expired|Inactive)|ExpiredToken/i.test(code)) return 'key_expired_or_disabled';
  // InvalidAccessKeyId.NotFound / AuthFailure.SecretIdNotFound 并不表示实例不存在。
  if (/InvalidAccessKey|InvalidSecretId|SecretIdNotFound|AccessKey(Id)?Not(Found|Exist)|MissingCredentials/i.test(code)
    || /Invalid(Security)?Token|AuthFailure\.Token(Failure|Invalid|NotFound)/i.test(code)) {
    return 'invalid_credentials';
  }
  if (/UnauthorizedOperation|Forbidden\.RAM/i.test(code)) return 'missing_permission';
  if (/ResourceNotFound|Instance(Id)?[._-]?Not(Found|Exist)|^NotFound$/i.test(code)) return 'not_found';

  // 京东云的 Forbidden / AccessDenied 可能只有 message 才能区分签名、密钥、时间或 IAM。
  if (/request.{0,24}(skew|expired)|expired request|signature.{0,12}expire|clock skew|请求.{0,8}过期|时间戳.{0,8}(过期|偏差)/i.test(message)) {
    return 'clock_skew';
  }
  if (/(access\s*key|密钥|token).{0,24}(disabled|expired|inactive|禁用|过期|停用)/i.test(message)) {
    return 'key_expired_or_disabled';
  }
  if (/signature.{0,48}(not\s*match|mismatch|invalid|fail|incorrect)|invalid\s*signature|sign\s*result\s*is\s*not\s*same/i.test(message)
    || /签名.{0,8}(不匹配|错误|无效|失败|不一致|不正确)/.test(message)) {
    return 'signature_mismatch';
  }
  // 京东云对不存在的 AccessKey 返回 403 "secret key is null"。
  if (/invalid\s*access\s*key|(access\s*key|secret\s*key|密钥).{0,24}(not\s*(found|exist)|invalid|无效|不存在)|secret\s*key\s*is\s*(null|empty)/i.test(message)) {
    return 'invalid_credentials';
  }
  if (/throttl|too many requests|rate limit|限流|请求过于频繁/i.test(message)) return 'rate_limited';
  if (/(region|service).{0,24}not (enabled|open|supported|activated)|unsupported region/i.test(message)
    || /(?:未|没有?)开通|(?:地域|区域|服务).{0,12}(未启用|不支持)/.test(message)) {
    return 'region_or_service_not_enabled';
  }
  if (/permission|denied|not authorized|\bIAM\b|无权|权限|未授权|拒绝访问/i.test(message)
    || /^(Forbidden|AccessDenied|Unauthorized|NoPermission|PermissionDenied)/i.test(code) || status === 403) {
    return 'missing_permission';
  }
  if (status === 401 || /^AuthFailure/i.test(code)) return 'invalid_credentials';
  if (status === 404) return 'not_found';
  return status === null ? 'network_unavailable' : 'provider_error';
}

/** 厂商原文只在这里参与判断，不写入 Error、cause 或日志。 */
export function cloudFailure(context: CloudRequestContext, httpStatus: number | null,
  rawCode?: unknown, rawMessage?: unknown, status = httpStatus): CloudProviderError {
  const { provider, credentials } = context;
  const { name, service, region } = providers[provider];
  const code = typeof rawCode === 'string' ? rawCode : '';
  const message = typeof rawMessage === 'string' ? rawMessage : '';
  const reason = classify(code, message.slice(0, 4096), status);
  const providerCode = safeCode(code, status, credentials);
  const action = safeAction(service, message, context);
  const detail = { reason, provider, providerCode, action, httpStatus };

  switch (reason) {
    case 'missing_permission': return new CloudAuthError(`${name}拒绝了操作 ${action}，当前凭据缺少该权限。`, detail);
    case 'signature_mismatch': return new CloudAuthError(`${name}请求签名不匹配。`, detail);
    case 'invalid_credentials': return new CloudAuthError(`${name}凭据无效。`, detail);
    case 'clock_skew': return new CloudAuthError(`${name}请求时间偏差过大或请求已过期。`, detail);
    case 'key_expired_or_disabled': return new CloudAuthError(`${name}密钥已过期或被停用。`, detail);
    case 'region_or_service_not_enabled': return new CloudProviderError('provider_error', region, detail);
    case 'rate_limited': return new CloudRateLimitError(undefined, detail);
    case 'not_found': return new CloudNotFoundError(undefined, detail);
    case 'network_unavailable': return new CloudNetworkError(undefined, detail);
    case 'provider_error':
      if (providerCode === 'FirewallRuleLimitExceed') return new CloudProviderError('provider_error', '该实例的防火墙规则数量已达上限。', detail);
      return new CloudProviderError('provider_error', status && status >= 500
        ? `${name}平台暂时不可用，请稍后重试。` : `${name}返回错误（${providerCode}）。`, detail);
  }
}
