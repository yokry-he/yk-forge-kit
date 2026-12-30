/** 仅包含可跨 REST 边界返回的字段，不携带厂商原文、请求头或底层异常。 */
export interface CloudErrorDetail {
  reason: 'invalid_credentials' | 'signature_mismatch' | 'missing_permission' | 'clock_skew'
    | 'key_expired_or_disabled' | 'rate_limited' | 'region_or_service_not_enabled'
    | 'not_found' | 'network_unavailable' | 'provider_error';
  provider: 'jdcloud-lavm' | 'tencent-lighthouse' | 'aliyun-swas';
  action: string;
  providerCode: string;
  httpStatus: number | null;
}

export type CloudProviderErrorCode =
  | 'auth_failed'
  | 'not_found'
  | 'rate_limited'
  | 'network_unavailable'
  | 'unsupported'
  | 'provider_error';

export class CloudProviderError extends Error {
  constructor(readonly code: CloudProviderErrorCode, message: string, readonly detail?: CloudErrorDetail) {
    super(message);
    this.name = new.target.name;
  }
}

export class CloudAuthError extends CloudProviderError {
  constructor(message = '云平台凭据校验失败。', detail?: CloudErrorDetail) { super('auth_failed', message, detail); }
}
export class CloudNotFoundError extends CloudProviderError {
  constructor(message = '云资源不存在或已被删除。', detail?: CloudErrorDetail) { super('not_found', message, detail); }
}
export class CloudRateLimitError extends CloudProviderError {
  constructor(message = '云平台请求频率受限，请稍后重试。', detail?: CloudErrorDetail) { super('rate_limited', message, detail); }
}
export class CloudNetworkError extends CloudProviderError {
  constructor(message = '无法连接云平台，请检查网络后重试。', detail?: CloudErrorDetail) { super('network_unavailable', message, detail); }
}
export class CloudUnsupportedError extends CloudProviderError {
  constructor(message = '当前云厂商不支持该操作。') { super('unsupported', message); }
}
