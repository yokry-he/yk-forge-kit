/** Typed provider failures surfaced across the REST boundary; messages must never include credentials. */
export type CloudProviderErrorCode =
  | 'auth_failed'
  | 'not_found'
  | 'rate_limited'
  | 'network_unavailable'
  | 'unsupported'
  | 'provider_error';

export class CloudProviderError extends Error {
  constructor(readonly code: CloudProviderErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class CloudAuthError extends CloudProviderError {
  constructor(message = '云平台凭据无效或无权限。') { super('auth_failed', message); }
}
export class CloudNotFoundError extends CloudProviderError {
  constructor(message = '云资源不存在或已被删除。') { super('not_found', message); }
}
export class CloudRateLimitError extends CloudProviderError {
  constructor(message = '云平台请求频率受限，请稍后重试。') { super('rate_limited', message); }
}
export class CloudNetworkError extends CloudProviderError {
  constructor(message = '无法连接云平台，请检查网络后重试。') { super('network_unavailable', message); }
}
export class CloudUnsupportedError extends CloudProviderError {
  constructor(message = '当前云厂商不支持该操作。') { super('unsupported', message); }
}